// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

//! `cargo xtask` builds the page into the folder `dist`, exactly as it goes online, and fails if it has
//! become too large.

mod licences;

use std::error::Error;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::{env, fs};

use flate2::Compression;
use flate2::write::GzEncoder;
use wasm_bindgen_cli_support::Bindgen;

type Result<T = ()> = std::result::Result<T, Box<dyn Error>>;

const TARGET: &str = "wasm32-unknown-unknown";

/// The program that holds the keys. The rest of the page needs no building.
const PROGRAM: &str = "bv-cipher";

/// The promise in PLAN.md, section 10: everything that the first visit loads, compressed.
const LIMIT_KB: usize = 500;

/// What Rust programs use, and every browser that can encrypt frames understands.
const FEATURES: [&str; 6] = [
    "--enable-bulk-memory",
    "--enable-multivalue",
    "--enable-mutable-globals",
    "--enable-nontrapping-float-to-int",
    "--enable-reference-types",
    "--enable-sign-ext",
];

fn main() -> Result {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .ok_or("no project folder")?;
    let dist = root.join("dist");
    if dist.exists() {
        fs::remove_dir_all(&dist)?;
    }
    copy(&root.join("web"), &dist)?;
    licences::write(root, &[PROGRAM], &dist.join("licences.txt"))?;
    program(root, &dist)?;
    weigh(&dist)
}

fn program(root: &Path, dist: &Path) -> Result {
    run(Command::new(env!("CARGO"))
        .current_dir(root)
        .args(["build", "--release", "--target", TARGET, "-p", PROGRAM])
        // For compilers that are newer than the one that this project asks for.
        .arg("--ignore-rust-version"))?;
    let name = PROGRAM.replace('-', "_");
    let built = target(root).join(TARGET).join("release").join(&name);
    Bindgen::new()
        .input_path(built.with_extension("wasm"))
        .web(true)?
        .omit_default_module_path(false)
        .typescript(false)
        .remove_name_section(true)
        .remove_producers_section(true)
        .generate(dist)?;
    let program = dist.join(format!("{name}_bg.wasm"));
    // Makes the program smaller. Everything works without it too.
    let done = Command::new("wasm-opt")
        .args(["-O3", "-o"])
        .args([&program, &program])
        .args(FEATURES)
        .status();
    if !done.is_ok_and(|status| status.success()) {
        println!("without wasm-opt");
    }
    Ok(())
}

/// How much a visitor loads.
fn weigh(dist: &Path) -> Result {
    let mut sum = 0;
    for (name, file) in files(dist, "")? {
        // Nobody loads these on the first visit.
        let aside = [
            "LICENSE",
            "licences.txt",
            "_headers",
            "_routes.json",
            "_worker.js",
            "connect.sh",
        ];
        if aside.iter().any(|end| name.contains(end)) {
            continue;
        }
        let mut packed = GzEncoder::new(Vec::new(), Compression::best());
        packed.write_all(&fs::read(file)?)?;
        let size = packed.finish()?.len();
        println!("{:>7.1} KB  {name}", kilo(size));
        sum += size;
    }
    println!("{:>7.1} KB  together, of {LIMIT_KB}", kilo(sum));
    if sum > LIMIT_KB * 1_000 {
        return Err("the page is too large".into());
    }
    Ok(())
}

#[allow(clippy::cast_precision_loss)]
fn kilo(size: usize) -> f64 {
    size as f64 / 1_000.0
}

fn files(folder: &Path, before: &str) -> Result<Vec<(String, PathBuf)>> {
    let mut all = Vec::new();
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let name = format!("{before}{}", entry.file_name().to_string_lossy());
        if entry.file_type()?.is_dir() {
            all.extend(files(&entry.path(), &format!("{name}/"))?);
        } else {
            all.push((name, entry.path()));
        }
    }
    all.sort();
    Ok(all)
}

/// Where cargo puts what it builds.
fn target(root: &Path) -> PathBuf {
    env::var_os("CARGO_TARGET_DIR").map_or_else(|| root.join("target"), PathBuf::from)
}

fn run(command: &mut Command) -> Result {
    let status = command
        .status()
        .map_err(|error| format!("{command:?}: {error}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("{command:?} failed").into())
    }
}

fn copy(from: &Path, to: &Path) -> Result {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}
