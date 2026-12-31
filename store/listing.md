<!-- Copyright (C) 2026 Manuel Herrador Muñoz
     SPDX-License-Identifier: AGPL-3.0-only -->

# BloodViewer in the Microsoft Store

Everything that Partner Center asks for, ready to copy. The rules behind it are in `PLAN.md`, section 7.

## The same in every language

| Field | |
|---|---|
| Name | BloodViewer |
| Category | Utilities & tools |
| Price | Free |
| Privacy page | https://bloodviewer.pages.dev/privacy |
| Website | https://bloodviewer.pages.dev |
| Support | https://github.com/PacifAIst/bloodviewer/issues |
| Licence | AGPL-3.0, https://github.com/PacifAIst/bloodviewer/blob/main/LICENSE |
| Package | `BloodViewer.msix`, from the workflow `connector` |
| Pictures | `store/pictures/`, three for each language. `store/pictures.mjs` takes them again |
| Collects personal data | No |

## English

**Short description**

Lets someone you trust click and type on this PC, while you watch. Works together with bloodviewer.pages.dev.

**Description**

This small program needs a web browser and the free page bloodviewer.pages.dev. On its own it does nothing.

BloodViewer is remote help with one link. The person who helps you sends you a link, you open it in your browser, and they see your screen. If they also have to click for you, this program lets them, but only after your yes.

• Nothing happens without your yes. If a web page has opened the program, it asks again in its own window, and no web page can press that button.
• Move your mouse, and the hand of your helper stops. Yours always comes first.
• "Stop" and "Pause" stay on top of everything.
• It ends together with the session. It never starts with your PC, saves nothing and never connects to the internet.
• About half a megabyte. No account, no advertising, open source.

Did somebody call you out of the blue and tell you to install this? Hang up. Banks, Microsoft and the police never ask to use your computer.

**What it can do** (one per line): Click and type for someone you help · Asks before every session · Your mouse always comes first · Ends by itself · Open source

**Search words:** remote help, remote support, screen sharing, help family, remote control

## Español

**Descripción breve**

Permite que alguien de confianza haga clic y escriba en este PC mientras tú miras. Funciona junto con bloodviewer.pages.dev.

**Descripción**

Este pequeño programa necesita un navegador y la página gratuita bloodviewer.pages.dev. Por sí solo no hace nada.

BloodViewer es ayuda a distancia con un enlace. Quien te ayuda te envía un enlace, lo abres en tu navegador y ve tu pantalla. Si además tiene que hacer clic por ti, este programa se lo permite, pero solo después de que digas que sí.

• No pasa nada sin que digas que sí. Si el programa lo ha abierto una página web, vuelve a preguntar en su propia ventana, y ninguna página puede pulsar ese botón.
• Mueve tu ratón y la mano de quien te ayuda se detiene. La tuya siempre manda.
• «Parar» y «Pausar» están siempre encima de todo.
• Se cierra con la sesión. Nunca arranca con el PC, no guarda nada y nunca se conecta a internet.
• Alrededor de medio megabyte. Sin cuenta, sin publicidad, de código abierto.

¿Te ha llamado alguien sin que lo esperases y te ha dicho que instales esto? Cuelga. Ni los bancos, ni Microsoft, ni la policía piden usar tu ordenador.

**Qué hace** (una por línea): Hace clic y escribe por la persona a la que ayudas · Pregunta antes de cada sesión · Tu ratón siempre manda · Se cierra solo · Código abierto

**Palabras de búsqueda:** ayuda a distancia, soporte remoto, compartir pantalla, ayudar a la familia, control remoto

## 中文（简体）

**简短说明**

让你信任的人在这台电脑上点击和输入，而你一直看着。需要配合 bloodviewer.pages.dev 使用。

**说明**

这个小程序需要浏览器和免费网页 bloodviewer.pages.dev，单独使用没有任何作用。

BloodViewer 用一个链接实现远程协助。帮助你的人发给你一个链接，你在浏览器中打开，对方就能看到你的屏幕。如果还需要对方替你点击，这个程序可以做到，但必须先得到你的同意。

• 没有你的同意，什么都不会发生。如果程序是由网页打开的，它会在自己的窗口中再次询问，任何网页都无法按下那个按钮。
• 你一移动鼠标，对方的操作就会停下，始终以你为先。
• “停止”和“暂停”始终在最上层。
• 随会话一起结束。从不随电脑启动，不保存任何内容，也从不连接互联网。
• 大约半兆字节。无需账户，没有广告，开放源代码。

有陌生人突然打电话让你安装它？请挂断。银行、微软和警察绝不会要求使用你的电脑。

**功能**（每行一个）：替对方点击和输入 · 每次会话前都会询问 · 你的鼠标始终优先 · 自动结束 · 开放源代码

**搜索词：** 远程协助, 远程支持, 屏幕共享, 帮助家人, 远程控制

## Why the package needs `runFullTrust`

> BloodViewer is an ordinary Win32 program of about 0.5 MB. It uses SendInput from user32.dll to move the pointer, click and type for a helper, after the user has said yes on the page and has opened the program. If the page has opened it through a link, the program asks once more in a message box of its own. SendInput isn't available without runFullTrust. The program has no driver, no service, no autostart and no administrator rights, reads and writes no files, and listens only on 127.0.0.1, where it accepts exactly one page: https://bloodviewer.pages.dev.

## Notes for the testers

> You need two browser windows, for example Edge on the test PC and Chrome on a phone or on a second PC. No account and no password are needed.
>
> 1. Second device: open https://bloodviewer.pages.dev, press "Help someone", and copy the link.
> 2. Test PC: open the link in Edge or Chrome. Press "Someone I know, or chose myself", and choose the entire screen.
> 3. The second device shows six digits. Type them on the test PC. Now the second device sees the screen.
> 4. Second device: press "Click for them". Test PC: press "Yes, let them". If the browser asks about other programs on this device, press "Allow".
> 5. Test PC: start BloodViewer from the start menu. It shows no window, because the page shows everything.
> 6. The second device can click and type now. Move the mouse of the test PC: the helper stops for two seconds.
> 7. Press "Stop sharing". The program ends by itself.
>
> Started alone, the program says that it needs the page, and ends after three minutes.
>
> Protection against misuse: the page first asks who wants to see the screen. If the answer is "Someone who contacted me", it stops, says why, and doesn't open that link again. The program never runs hidden and has no access without the user being there.

## What only the owner can do

1. Make a developer account at https://developer.microsoft.com/microsoft-store/register, and reserve the name "BloodViewer".
2. Copy three values from "Product identity": `Package/Identity/Name`, `Package/Identity/Publisher` and `Package/Properties/PublisherDisplayName`. They aren't secret. They go into `store/pack.ps1`.
3. Upload the package and the texts above, answer the questions about age, and send it in.
