# Copyright (C) 2026 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only

"""Recomputes vectors/bloodviewer-v1.json from docs/PROTOCOL.md, without any code from the crates.

    pip install kyber-py cryptography pynacl
    python vectors/check.py
"""

import base64
import hashlib
import hmac
import json
import pathlib

from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from kyber_py.ml_kem import ML_KEM_1024
from nacl.bindings import crypto_aead_xchacha20poly1305_ietf_encrypt as xchacha

V = json.loads((pathlib.Path(__file__).parent / "bloodviewer-v1.json").read_text())
un = bytes.fromhex
DIRECTION = {"helper": "h2p", "person": "p2h"}


def number(n, size):
    return n.to_bytes(size, "little")


def name(text):
    return b"bloodviewer v1 " + text


def sha(label, *parts):
    return hashlib.sha512(b"".join(number(len(p), 8) + p for p in (name(label), *parts))).digest()


def expand(key, label, context, size):
    out, block, n = b"", b"", 1
    while len(out) < size:
        block = hmac.digest(key, block + name(label) + b"\0" + context + bytes([n]), "sha512")
        out, n = out + block, n + 1
    return out[:size]


def derive(salt, key, label, context, size):
    return expand(hmac.digest(salt, key, "sha512"), label, context, size)


def public(key):
    return key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)


def signal(key, nonce, count, text):
    return nonce + xchacha(number(count, 4) + text, None, nonce, key)


class Keys:
    """The keys of one epoch, seen from one side."""

    def __init__(self, n, root, side):
        self.n, self.root, self.side, self.counters = n, root, side, {}

    def seal(self, stream, clear, text):
        key = expand(self.root, b"frame", f"{DIRECTION[self.side]} {stream}".encode(), 32)
        counter = self.counters.get(stream, 0)
        self.counters[stream] = counter + 1
        nonce = bytes(8) + number(counter, 4)
        sealed = ChaCha20Poly1305(key).encrypt(nonce, text[clear:], text[:clear])
        return text[:clear] + sealed + bytes([clear, self.n % 256]) + number(counter, 4)


def same(what, mine, theirs):
    assert mine == (un(theirs) if isinstance(mine, bytes) else theirs), f"{what} is different"


secret = un(V["link"]["secret"])
fragment = b"\x01" + secret + sha(b"link check", b"\x01", secret)[:2]
same("fragment", base64.urlsafe_b64encode(fragment).rstrip(b"=").decode(), V["link"]["fragment"])
link = name(b"link")
same("room", derive(link, secret, b"room", b"", 16).hex(), V["link"]["room"])

random = iter(map(un, V["random"]))
from_person = derive(link, secret, b"signal", b"p2h", 32)
same("hello", signal(from_person, next(random), 1, b"hello"), V["hello"])

root = derive(link, secret, b"root 0", b"", 64)
transcript = sha(b"start")
for side in ("helper", "person"):
    transcript = sha(b"bind", transcript, un(V["details"][side]))

helper = person = None
frames = iter(V["frames"])
for n, wire in enumerate(V["rounds"]):
    header = lambda kind, n=n: bytes([kind]) + number(n, 4)
    wrap = lambda keys, text: keys.seal("round", 0, text) if keys else text

    x, seed, nonce = X25519PrivateKey.from_private_bytes(next(random)), next(random), next(random)
    ek, dk = ML_KEM_1024._keygen_internal(seed[:32], seed[32:])
    offer = sha(b"commit", nonce)[:32] + public(x) + ek
    same("offer", wrap(helper, header(1) + offer), wire["offer"])

    y, message = X25519PrivateKey.from_private_bytes(next(random)), next(random)
    from_kem, ciphertext = ML_KEM_1024._encaps_internal(ek, message)
    assert ML_KEM_1024.decaps(dk, ciphertext) == from_kem
    from_x = y.exchange(X25519PublicKey.from_public_bytes(public(x)))
    answer = public(y) + ciphertext
    transcript = sha(b"round", transcript, number(n, 4), offer, answer)
    root = derive(root, from_kem + from_x, b"root", transcript, 64)
    proof = expand(root, b"proof person", transcript, 32)
    same("answer", wrap(person, header(2) + answer + proof), wire["answer"])

    proof = nonce + expand(root, b"proof helper", transcript + nonce, 32)
    same("proof", wrap(helper, header(3) + proof), wire["proof"])
    helper, person = Keys(n + 1, root, "helper"), Keys(n + 1, root, "person")
    same("done", wrap(person, header(4)), wire["done"])

    if n == 0:
        code = derive(name(b"code"), transcript + nonce, b"code", b"", 8)
        code = int.from_bytes(code, "little") % 10**6
        same("code", f"{code // 1000:03} {code % 1000:03}", V["code"])
        from_person = expand(root, b"session signal", b"p2h", 32)
    for _ in range(8):
        f = next(frames)
        assert f["key"] == n + 1
        keys = {"helper": helper, "person": person}[f["from"]]
        same("frame", keys.seal(f["stream"], f["clear"], un(f["plain"])), f["sealed"])

same("later", signal(from_person, next(random), 1, b"another route"), V["later"])
assert next(random, None) is None and next(frames, None) is None
print("OK: every byte of bloodviewer-v1.json follows from the written protocol")
