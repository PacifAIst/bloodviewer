# Copyright (C) 2026 Manuel Herrador Muñoz
# SPDX-License-Identifier: AGPL-3.0-only
#
# A window that writes down what the mouse and the keyboard do to it. The test reads the file.
param([string]$File)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$form = New-Object Windows.Forms.Form
$form.Text = "Watcher"; $form.TopMost = $true; $form.FormBorderStyle = "None"; $form.StartPosition = "Manual"
$form.Bounds = New-Object Drawing.Rectangle 0, 0, 700, 500
$box = New-Object Windows.Forms.TextBox
$box.Multiline = $true; $box.Dock = "Fill"; $box.Font = New-Object Drawing.Font "Segoe UI", 20
$form.Controls.Add($box)
$script:log = New-Object Collections.ArrayList
function Note($what) { [void]$script:log.Add($what); 
    $all = @{ log = $script:log; text = $box.Text } | ConvertTo-Json -Compress
    # The test may be reading it at this very moment.
    for ($i = 0; $i -lt 50; $i++) { try { [IO.File]::WriteAllText($File, $all); return } catch { Start-Sleep -Milliseconds 5 } } }
$box.Add_MouseDown({ Note "down $($_.Button) $($_.X),$($_.Y)" })
$box.Add_MouseUp({ Note "up $($_.Button)" })
$box.Add_MouseWheel({ Note "wheel $($_.Delta)" })
$box.Add_KeyDown({ Note "key $($_.KeyCode)" })
$box.Add_KeyUp({ Note "keyup $($_.KeyCode)" })
$box.Add_TextChanged({ Note "text" })
# No menu, because it would swallow what comes after a click with the other button.
$box.ContextMenuStrip = New-Object Windows.Forms.ContextMenuStrip
$form.Add_Shown({ $form.Activate(); [void]$box.Focus(); Note "ready" })
[Windows.Forms.Application]::Run($form)
