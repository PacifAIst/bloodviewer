// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Every word of the page in English, Spanish and Chinese. The English words are the key, so the page can be read
// without this file. `{0}` is filled in later.

const PLACE = "language";

/** What the browser calls each language, and what the page is told. */
export const LANGUAGES = { en: "en", es: "es", zh: "zh-Hans" };

const WORDS = {
  // The frame around everything
  "remote help": ["ayuda a distancia", "远程协助"],
  "BloodViewer – remote help with one link": ["BloodViewer: ayuda a distancia con un enlace", "BloodViewer：一个链接，远程协助"],
  "Sharing your screen – BloodViewer": ["Compartiendo tu pantalla: BloodViewer", "正在共享你的屏幕：BloodViewer"],
  Connection: ["Conexión", "连接"],
  Donate: ["Donar", "捐助"],
  "Source code": ["Código fuente", "源代码"],
  Privacy: ["Privacidad", "隐私"],
  "Test version. Not reviewed by anyone outside the project.": [
    "Versión de prueba. Nadie de fuera del proyecto la ha revisado.",
    "测试版，尚未经过项目以外的人审查。",
  ],

  // The drawing and the steps
  You: ["Tú", "你"],
  "Your helper": ["Quien te ayuda", "帮助你的人"],
  "The person you help": ["La persona a la que ayudas", "你要帮助的人"],
  "Step 1 of 3": ["Paso 1 de 3", "第 1 步，共 3 步"],
  "Step 2 of 3": ["Paso 2 de 3", "第 2 步，共 3 步"],
  "Step 3 of 3": ["Paso 3 de 3", "第 3 步，共 3 步"],

  // The helper makes a link
  "Help someone with their computer": ["Ayuda a alguien con su ordenador", "帮别人解决电脑问题"],
  "Make a link and send it to them. They open it and show you their screen.": [
    "Crea un enlace y envíaselo. Lo abre y te enseña su pantalla.",
    "创建一个链接发给对方。对方打开后，就能给你看屏幕。",
  ],
  "Nothing to install to see the screen": ["Nada que instalar para ver la pantalla", "看屏幕无需安装任何东西"],
  "Post-quantum encryption, from device to device": ["Cifrado poscuántico, de dispositivo a dispositivo", "后量子加密，设备之间全程保护"],
  "Less than 1 MB for everything": ["Menos de 1 MB en total", "全部加起来不到 1 MB"],
  "0.3 MB page, 0.5 MB program, made with Blood": [
    "Página de 0,3 MB, programa de 0,5 MB, hecho con Blood",
    "网页 0.3 MB，程序 0.5 MB，用 Blood 编写",
  ],
  "They can stop at any moment": ["Puede parar en cualquier momento", "对方随时可以停止"],
  "Do you need help yourself?": ["¿Eres tú quien necesita ayuda?", "需要帮助的是你吗？"],
  "Ask someone you trust to open this page and send you a link.": [
    "Pide a alguien de confianza que abra esta página y te envíe un enlace.",
    "请你信任的人打开这个网页，给你发一个链接。",
  ],
  "Help someone": ["Ayudar a alguien", "帮助别人"],
  "Send this link to them": ["Envíale este enlace", "把这个链接发给对方"],
  "Send it only to the person you help. They open it on their computer.": [
    "Envíalo solo a la persona a la que ayudas. Tiene que abrirlo en su ordenador.",
    "只发给你要帮助的人，请对方在电脑上打开。",
  ],
  "Copy the link": ["Copiar el enlace", "复制链接"],
  Copied: ["Copiado", "已复制"],
  "Copy the link from the field above.": ["Copia el enlace del campo de arriba.", "请从上面的框里复制链接。"],
  Send: ["Enviar", "发送"],
  "Open this link on your computer, so that I can help you:": [
    "Abre este enlace en tu ordenador para que pueda ayudarte:",
    "请在电脑上打开这个链接，我来帮你：",
  ],
  "Waiting for them. Keep this page open.": ["Esperando a la otra persona. No cierres esta página.", "正在等待对方。请不要关闭这个页面。"],
  "Somebody else has opened this link too, and was sent away.": [
    "Otra persona también ha abierto este enlace, y no se le ha dejado entrar.",
    "还有别人打开了这个链接，已被拒绝。",
  ],
  "They’re here. Connecting…": ["Ya está aquí. Conectando…", "对方来了，正在连接…"],
  Cancel: ["Cancelar", "取消"],

  // The person opens it, and the question about scams
  "Who wants to see your screen?": ["¿Quién quiere ver tu pantalla?", "谁想看你的屏幕？"],
  "Whoever sent the link": ["Quien envió el enlace", "发链接的人"],
  "Please answer honestly, also if somebody has told you what to press.": [
    "Responde con sinceridad, aunque alguien te haya dicho qué pulsar.",
    "请如实回答，即使有人告诉过你该按哪个。",
  ],
  "Someone I know, or chose myself": ["Alguien que conozco o que he elegido yo", "我认识的人，或我自己找的人"],
  "Family, a friend, a colleague, or a technician I looked for": [
    "De la familia, una amistad, alguien del trabajo o un técnico que he buscado yo",
    "家人、朋友、同事，或我自己找的技术人员",
  ],
  "Someone who contacted me": ["Alguien que me ha contactado", "主动联系我的人"],
  "A call, a message, or a warning on my screen, even if they say they are from my bank or Microsoft": [
    "Una llamada, un mensaje o un aviso en mi pantalla, aunque diga que es de mi banco o de Microsoft",
    "来电、短信或屏幕上的警告，即使对方自称是银行或微软",
  ],
  "Banks, Microsoft and the police never ask to see your screen.": [
    "Ni los bancos, ni Microsoft, ni la policía te piden nunca ver tu pantalla.",
    "银行、微软和警察绝不会要求看你的屏幕。",
  ],
  "Stop here. This is how scams begin": ["Para aquí. Así empiezan las estafas", "请停在这里，诈骗就是这样开始的"],
  "You have done nothing wrong, and nobody has seen your screen here.": [
    "No has hecho nada malo, y aquí nadie ha visto tu pantalla.",
    "你没有做错什么，也没有人在这里看到你的屏幕。",
  ],
  "Hang up, and don’t answer any more.": ["Cuelga y no respondas más.", "挂断电话，不要再回复。"],
  "Call someone you trust. If it is about money, call your bank with the number on your card.": [
    "Llama a alguien de confianza. Si se trata de dinero, llama a tu banco con el número que está en tu tarjeta.",
    "打电话给你信任的人。如果涉及钱，请拨打银行卡上的号码联系银行。",
  ],
  "If they have already been in your computer, turn it off.": [
    "Si ya han entrado en tu ordenador, apágalo.",
    "如果对方已经进入过你的电脑，请关机。",
  ],
  "Did you press the wrong button? Then ask the person you know for a new link. This one stays closed.": [
    "¿Has pulsado el botón equivocado? Pide un enlace nuevo a la persona que conoces. Este queda cerrado.",
    "按错了吗？请向你认识的人要一个新的链接，这个链接不会再打开。",
  ],
  "Show your screen to your helper": ["Enseña tu pantalla a quien te ayuda", "给帮助你的人看你的屏幕"],
  "Close your bank and your email first. Your helper will see everything on your screen.": [
    "Cierra antes tu banco y tu correo. Quien te ayuda verá todo lo que haya en tu pantalla.",
    "请先关闭网上银行和邮箱。帮助你的人会看到你屏幕上的一切。",
  ],
  "Close your bank and your email first": ["Cierra antes tu banco y tu correo", "请先关闭网上银行和邮箱"],
  "Your helper will see everything on your screen. You can pause or stop at any moment.": [
    "Quien te ayuda verá todo lo que haya en tu pantalla. Puedes pausar o parar en cualquier momento.",
    "帮助你的人会看到你屏幕上的一切。你随时可以暂停或停止。",
  ],
  "Choose the entire screen, and click on its picture.": ["Elige toda la pantalla y haz clic en su imagen.", "选择“整个屏幕”，再点击它的图片。"],
  "Press “Share”.": ["Pulsa «Compartir».", "点击“分享”。"],
  "Share my screen": ["Compartir mi pantalla", "共享我的屏幕"],
  "No, thank you": ["No, gracias", "不用了，谢谢"],
  "Nothing was shared. Press the button again if you want to.": [
    "No se ha compartido nada. Si quieres hacerlo, vuelve a pulsar el botón.",
    "没有共享任何内容。如果想共享，请再按一次按钮。",
  ],
  "Your computer doesn’t let the browser see the screen. Allow it in the system settings, under privacy.": [
    "Tu ordenador no deja que el navegador vea la pantalla. Permítelo en los ajustes del sistema, en privacidad.",
    "你的电脑不允许浏览器查看屏幕。请在系统设置的隐私部分允许。",
  ],
  "Open this link on the computer": ["Abre este enlace en el ordenador", "请在电脑上打开这个链接"],
  "Phones and tablets can’t share their screen from a web page. Open the same link on the computer that needs help.": [
    "Los móviles y las tabletas no pueden compartir su pantalla desde una página web. Abre el mismo enlace en el ordenador que necesita ayuda.",
    "手机和平板无法通过网页共享屏幕。请在需要帮助的电脑上打开同一个链接。",
  ],
  "Start page": ["Página de inicio", "返回首页"],
  "Waiting for your helper": ["Esperando a quien te ayuda", "正在等待帮助你的人"],
  "They can’t see anything yet. Keep this page open.": ["Todavía no ve nada. No cierres esta página.", "对方现在什么都看不到。请不要关闭这个页面。"],
  Stop: ["Parar", "停止"],

  // The six digits
  "Read these digits to them": ["Léele estos números", "把这些数字念给对方听"],
  "Say them on the phone or with “Talk”. They type them on their page, and then you see their screen. That proves that nobody sits in between.": [
    "Díselos por teléfono o con «Hablar». Los escribe en su página y entonces ves su pantalla. Así se demuestra que no hay nadie en medio.",
    "用电话或“说话”告诉对方。对方在自己的页面输入后，你就能看到屏幕。这能证明中间没有别人。",
  ],
  "Type the six digits": ["Escribe los seis números", "输入六位数字"],
  "Your helper reads them to you. They can’t see your screen before you have typed them.": [
    "Te los lee quien te ayuda. No puede ver tu pantalla hasta que los escribas.",
    "帮助你的人会念给你听。在你输入之前，对方看不到你的屏幕。",
  ],
  Done: ["Listo", "完成"],
  "It has to be six digits.": ["Tienen que ser seis números.", "必须是六位数字。"],
  "Those are not the right digits. Ask your helper to read them once more. Tries left: {0}": [
    "Esos no son los números correctos. Pide a quien te ayuda que los lea otra vez. Intentos que quedan: {0}",
    "数字不对。请让帮助你的人再念一遍。剩余次数：{0}",
  ],

  // During the session
  "Your helper sees your screen": ["Quien te ayuda ve tu pantalla", "对方正在看你的屏幕"],
  "They can only look. They can’t click or type.": ["Solo puede mirar. No puede hacer clic ni escribir.", "对方只能看，不能点击，也不能输入。"],
  "Pause before you open your bank or type a password.": [
    "Pausa antes de abrir tu banco o escribir una contraseña.",
    "打开网上银行或输入密码之前，请先暂停。",
  ],
  Paused: ["En pausa", "已暂停"],
  "Your helper sees nothing now. Press “Go on” to show your screen again.": [
    "Quien te ayuda no ve nada ahora. Pulsa «Seguir» para volver a enseñar tu pantalla.",
    "对方现在什么都看不到。按“继续”再次显示你的屏幕。",
  ],
  Pause: ["Pausar", "暂停"],
  "Go on": ["Seguir", "继续"],
  "The small window stays on top of everything. If you close it, sharing pauses.": [
    "La ventanita se queda encima de todo. Si la cierras, se pausa.",
    "小窗口会一直显示在最前面。关闭它，共享就会暂停。",
  ],
  "They have paused. You see their screen again when they press “Go on”.": [
    "La otra persona ha pausado. Verás su pantalla otra vez cuando pulse «Seguir».",
    "对方已暂停。对方按“继续”后，你会再次看到屏幕。",
  ],
  "Stop sharing": ["Dejar de compartir", "停止共享"],
  Talk: ["Hablar", "说话"],
  "Stop talking": ["Dejar de hablar", "停止说话"],
  "No microphone": ["Sin micrófono", "没有麦克风"],
  "Zoom in": ["Ampliar", "放大"],
  "Whole screen": ["Ver entera", "查看全部"],
  "Full screen": ["Pantalla completa", "全屏"],
  "Here comes their screen…": ["Aquí llega su pantalla…", "对方的屏幕马上出现…"],
  "The connection is lost. Looking for a new way…": ["Se ha perdido la conexión. Buscando otro camino…", "连接断开，正在寻找新的线路…"],
  "Connected directly.": ["Conexión directa.", "已直接连接。"],
  "Connected through a TURN server.": ["Conexión a través de un servidor TURN.", "已通过 TURN 服务器连接。"],
  "{0} × {1} · {2} pictures a second · direct": ["{0} × {1} · {2} imágenes por segundo · directa", "{0} × {1} · 每秒 {2} 帧 · 直接连接"],
  "{0} × {1} · {2} pictures a second · through your TURN server": [
    "{0} × {1} · {2} imágenes por segundo · por tu servidor TURN",
    "{0} × {1} · 每秒 {2} 帧 · 通过 TURN 服务器",
  ],

  // The end, and why
  Finished: ["Terminado", "已结束"],
  "Nobody sees a screen any more.": ["Ya nadie ve ninguna pantalla.", "现在谁都看不到屏幕了。"],
  "They have ended it": ["La otra persona ha terminado", "对方已结束"],
  "Nobody sees a screen any more. For another time, make a new link.": [
    "Ya nadie ve ninguna pantalla. Para otra vez, cread un enlace nuevo.",
    "现在谁都看不到屏幕了。下次请创建新的链接。",
  ],
  "The connection is lost": ["Se ha perdido la conexión", "连接已断开"],
  "One of you has no internet any more. Try again with a new link.": [
    "Uno de los dos se ha quedado sin internet. Probad otra vez con un enlace nuevo.",
    "有一方的网络断了。请用新的链接再试一次。",
  ],
  "Your networks don’t let you connect": ["Vuestras redes no os dejan conectar", "你们的网络无法互相连接"],
  "Try another network, for example a phone’s hotspot. Or set up a TURN server under “Connection”: one of you is enough.": [
    "Probad con otra red, por ejemplo compartiendo internet desde un móvil. O poned un servidor TURN en «Conexión»: basta con que lo haga uno de los dos.",
    "请换一个网络试试，例如手机热点。也可以在“连接”中设置 TURN 服务器，一方设置就够了。",
  ],
  "Two people are here already": ["Ya hay dos personas", "已经有两个人了"],
  "This link works for two. If you should be one of them, ask for a new link.": [
    "Este enlace es para dos. Si tú deberías ser una de ellas, pide un enlace nuevo.",
    "这个链接只供两个人使用。如果你应该是其中之一，请要一个新的链接。",
  ],
  "This link doesn’t work any more": ["Este enlace ya no funciona", "这个链接已失效"],
  "Links end after a day, or when they were used too often. Ask for a new one.": [
    "Los enlaces caducan al cabo de un día, o si se usan demasiadas veces. Pide uno nuevo.",
    "链接在一天后，或使用次数过多时失效。请要一个新的。",
  ],
  "No internet?": ["¿Sin internet?", "没有网络？"],
  "BloodViewer can’t be reached. Check your connection and try again.": [
    "No se puede llegar a BloodViewer. Comprueba tu conexión y prueba otra vez.",
    "无法连接到 BloodViewer。请检查网络后再试。",
  ],
  "Open in another tab": ["Abierto en otra pestaña", "已在另一个标签页打开"],
  "You go on in the other tab. You can close this one.": ["Sigue en la otra pestaña. Puedes cerrar esta.", "请在另一个标签页继续，这个可以关闭。"],
  "Stopped, to be safe": ["Detenido por seguridad", "为了安全，已停止"],
  "The two sides don’t have the same keys. Somebody may be in between. Make a new link and send it another way.": [
    "Los dos lados no tienen las mismas claves. Puede haber alguien en medio. Cread un enlace nuevo y enviadlo por otro medio.",
    "双方的密钥不一致，中间可能有别人。请创建新的链接，换一种方式发送。",
  ],
  "Three times the wrong digits": ["Tres veces los números equivocados", "三次输入错误"],
  "Nothing of your screen was shown. If your helper really is who you think, ask them for a new link.": [
    "No se ha enseñado nada de tu pantalla. Si quien te ayuda es de verdad quien crees, pídele un enlace nuevo.",
    "你的屏幕没有被看到。如果帮助你的人确实是你认识的人，请向对方要一个新的链接。",
  ],
  "This link is damaged": ["Este enlace está dañado", "链接不完整"],
  "A part of it is missing. Copy all of it, or ask for it again.": [
    "Le falta una parte. Cópialo entero o pídelo otra vez.",
    "缺少一部分。请复制完整的链接，或请对方重新发送。",
  ],
  "This page is too old for the link": ["Esta página es demasiado antigua para el enlace", "这个页面的版本太旧，打不开这个链接"],
  "Load the page again.": ["Vuelve a cargar la página.", "请重新加载页面。"],
  "Something went wrong": ["Algo ha ido mal", "出错了"],
  "This browser is too old": ["Este navegador es demasiado antiguo", "这个浏览器太旧了"],
  "BloodViewer never works without its encryption, and this browser can’t do it. Please update it, or use a new Chrome, Edge, Firefox or Safari.": [
    "BloodViewer nunca funciona sin su cifrado, y este navegador no es capaz de hacerlo. Actualízalo o usa una versión nueva de Chrome, Edge, Firefox o Safari.",
    "BloodViewer 绝不会在没有加密的情况下工作，而这个浏览器不支持。请更新浏览器，或使用新版的 Chrome、Edge、Firefox 或 Safari。",
  ],

  // Clicking and typing: the person's side
  "Let them click and type": ["Dejarle hacer clic y escribir", "允许对方点击和输入"],
  "Only let them look": ["Dejarle solo mirar", "只让对方看"],
  "Your helper asks something": ["Quien te ayuda pide algo", "帮助你的人有请求"],
  "Your helper asks to click and type": ["Quien te ayuda pide hacer clic y escribir", "帮助你的人想点击和输入"],
  "Say yes only if you know what they want to do. You can take it back at any moment.": [
    "Di que sí solo si sabes lo que quiere hacer. Puedes quitárselo en cualquier momento.",
    "只有清楚对方要做什么时才同意。你随时可以收回。",
  ],
  "Yes, let them": ["Sí, dejarle", "同意"],
  No: ["No", "不同意"],
  Answer: ["Responder", "回答"],
  "Now open BloodViewer on this computer": ["Ahora abre BloodViewer en este ordenador", "现在在这台电脑上打开 BloodViewer"],
  "If your browser asks about other programs, press “Allow”. It asks only the first time.": [
    "Si tu navegador pregunta por otros programas, pulsa «Permitir». Solo pregunta la primera vez.",
    "如果浏览器询问是否访问其他程序，请按“允许”。只在第一次询问。",
  ],
  "Looking for the program…": ["Buscando el programa…", "正在寻找程序…"],
  "Your BloodViewer program is too old for this page. Get the new one, and open it.": [
    "Tu programa BloodViewer es demasiado antiguo para esta página. Consigue el nuevo y ábrelo.",
    "你的 BloodViewer 程序太旧，无法与此页面配合。请获取新版本并打开。",
  ],
  "The program is open. Press “Yes” in its window.": ["El programa está abierto. Pulsa «Sí» en su ventana.", "程序已打开。请在它的窗口中按“是”。"],
  "Your browser doesn’t let this page reach the program. Press the symbol next to the address, and allow it there.": [
    "Tu navegador no deja que esta página llegue al programa. Pulsa el símbolo que hay junto a la dirección y permítelo ahí.",
    "浏览器不允许此页面访问该程序。请按地址旁边的图标，在那里允许。",
  ],
  "It isn’t in the Microsoft Store yet, so only testers have it.": [
    "Todavía no está en Microsoft Store, así que solo lo tiene quien hace pruebas.",
    "它还没有在 Microsoft Store 上架，目前只有测试人员有。",
  ],
  "Your helper can click and type": ["Quien te ayuda puede hacer clic y escribir", "帮助你的人可以点击和输入"],
  "Move your mouse whenever you want: yours always comes first.": [
    "Mueve tu ratón cuando quieras: el tuyo siempre manda.",
    "你随时可以移动鼠标，你的操作始终优先。",
  ],
  "You don’t have it yet?": ["¿Todavía no lo tienes?", "还没有这个程序？"],
  "Open a terminal, paste this line, and press Enter. It needs no password.": [
    "Abre un terminal, pega esta línea y pulsa Intro. No pide ninguna contraseña.",
    "打开终端，粘贴这一行，然后按回车。不需要密码。",
  ],
  "Never paste a line because a caller tells you to.": [
    "Nunca pegues una línea porque te lo diga alguien por teléfono.",
    "绝不要因为电话里有人要求就粘贴命令。",
  ],
  Copy: ["Copiar", "复制"],
  "Your Mac asks once. Switch on BloodViewer under “Accessibility”, and it goes on by itself.": [
    "Tu Mac pregunta una sola vez. Activa BloodViewer en «Accesibilidad» y seguirá solo.",
    "Mac 只询问一次。请在“辅助功能”中打开 BloodViewer，之后会自动继续。",
  ],
  "This computer doesn’t let any program click. Your helper can still look.": [
    "Este ordenador no deja hacer clic a ningún programa. Quien te ayuda puede seguir mirando.",
    "这台电脑不允许任何程序点击。帮助你的人仍然可以看。",
  ],
  "If your computer asks about remote control, allow it. You can take the mouse back at any moment.": [
    "Si tu ordenador pregunta por el control remoto, permítelo. Puedes recuperar el ratón en cualquier momento.",
    "如果电脑询问远程控制，请允许。你随时可以收回鼠标。",
  ],
  "To let them click, share your entire screen. Stop, and ask for a new link.": [
    "Para que pueda hacer clic, comparte la pantalla completa. Detén esto y pide un enlace nuevo.",
    "要让对方点击，需要共享整个屏幕。请停止，并要一个新的链接。",
  ],
  "The program has ended. Your helper can only look now.": [
    "El programa se ha cerrado. Quien te ayuda ya solo puede mirar.",
    "程序已关闭。帮助你的人现在只能看。",
  ],

  // Clicking and typing: the helper's side
  "Click for them": ["Hacer clic yo", "替对方点击"],
  Asked: ["Pedido", "已请求"],
  "Only look": ["Solo mirar", "只看"],
  Keyboard: ["Teclado", "键盘"],
  "Other screen": ["Otra pantalla", "另一个屏幕"],
  "Asked. They have to say yes on their computer.": ["Pedido. Tiene que decir que sí en su ordenador.", "已请求。对方需要在电脑上同意。"],
  "You can click and type now.": ["Ya puedes hacer clic y escribir.", "现在你可以点击和输入了。"],
  "Tap to click. Hold for the other mouse button. Two fingers scroll.": [
    "Toca para hacer clic. Mantén el dedo para el botón derecho. Con dos dedos te desplazas.",
    "轻点为单击，长按为鼠标右键，双指滚动。",
  ],
  "You can only look now.": ["Ahora solo puedes mirar.", "现在你只能看。"],
  "They would rather click themselves.": ["Prefiere hacer clic por su cuenta.", "对方想自己点击。"],
  "They share only one window. To click, you need to see their entire screen.": [
    "Solo comparte una ventana. Para hacer clic tienes que ver toda su pantalla.",
    "对方只共享了一个窗口。要点击，需要看到整个屏幕。",
  ],
  "They are using the mouse. Wait a moment.": ["Está usando el ratón. Espera un momento.", "对方正在使用鼠标，请稍等。"],
  "Their computer protects this window. Only they can click there.": [
    "Su ordenador protege esta ventana. Solo puede hacer clic la otra persona.",
    "对方的电脑保护了这个窗口，只有对方能点击。",
  ],
  "Their computer doesn’t let anybody click for them.": [
    "Su ordenador no deja que nadie haga clic por esa persona.",
    "对方的电脑不允许别人代为点击。",
  ],

  // How strong the encryption is
  "Two locks at once": ["Dos cerraduras a la vez", "两把锁同时使用"],
  "Every key is made with ML-KEM-1024, the largest size of the new post-quantum standard, and with X25519, the proven one. An attacker has to break both.": [
    "Cada clave se crea con ML-KEM-1024, el tamaño más grande del nuevo estándar poscuántico, y con X25519, el de eficacia probada. Un atacante tendría que romper los dos.",
    "每个密钥都同时用 ML-KEM-1024（新后量子标准的最大规格）和久经考验的 X25519 生成。攻击者必须把两者都攻破。",
  ],
  "The idea of X-Wing, one size larger": ["La idea de X-Wing, una talla más", "X-Wing 的思路，更大一号"],
  "X-Wing also combines both kinds, with ML-KEM-768. We use the larger ML-KEM-1024 and our own published protocol.": [
    "X-Wing también combina los dos tipos, con ML-KEM-768. Nosotros usamos ML-KEM-1024, más grande, y un protocolo propio y publicado.",
    "X-Wing 同样结合两种算法，使用 ML-KEM-768。我们使用更大的 ML-KEM-1024 和自己公开的协议。",
  ],
  "New keys every two minutes": ["Claves nuevas cada dos minutos", "每两分钟更换密钥"],
  "Old keys are erased. Screen, voice, clicks and messages each have their own key, sealed with ChaCha20-Poly1305.": [
    "Las antiguas se borran. Pantalla, voz, clics y mensajes tienen cada uno su propia clave, sellados con ChaCha20-Poly1305.",
    "旧密钥会被清除。屏幕、声音、点击和消息各有自己的密钥，并用 ChaCha20-Poly1305 加密。",
  ],
  "Layer on layer": ["Capa sobre capa", "层层加密"],
  "All of this travels inside the encryption that browsers already have (DTLS), and our server only accepts TLS 1.3.": [
    "Todo viaja además dentro del cifrado que ya llevan los navegadores (DTLS), y nuestro servidor solo acepta TLS 1.3.",
    "所有内容还会在浏览器自带的加密（DTLS）中传输，我们的服务器只接受 TLS 1.3。",
  ],
  "Six digits against anyone in between": ["Seis números contra quien se ponga en medio", "六位数字防止中间人"],
  "The secret in the link never reaches a server, and the digits you read aloud show that nobody sits in the middle.": [
    "El secreto del enlace nunca llega a un servidor, y los números que se leen en voz alta demuestran que no hay nadie en medio.",
    "链接中的密钥从不发送到服务器，读出的数字能证明中间没有别人。",
  ],
  "How strong is the encryption?": ["¿Cómo de fuerte es el cifrado?", "加密有多强？"],
  "Made so that a future quantum computer can’t open today’s session either. There is no weaker mode.": ["Pensado para que tampoco un futuro ordenador cuántico pueda abrir la sesión de hoy. No existe un modo más débil.", "即使未来的量子计算机，也不应能打开今天的会话。没有更弱的模式。"],
  "Open source, tested, and not yet reviewed by outside experts.": ["Código abierto y probado, aún sin revisión de expertos externos.", "开放源代码，经过测试，尚未经外部专家审查。"],
  "Read every detail": ["Leer todos los detalles", "阅读全部细节"],
  "Close": ["Cerrar", "关闭"],

  // Settings of the connection
  "Most people need nothing here. If two networks don’t let you connect, a TURN server passes everything on. It can’t read any of it. One of you is enough to have one.": [
    "La mayoría no necesita nada de esto. Si las dos redes no os dejan conectar, un servidor TURN lo transmite todo sin poder leer nada. Basta con que uno de los dos tenga uno.",
    "大多数人不需要设置。如果两边的网络无法互相连接，TURN 服务器可以转发所有内容，但它什么也读不到。有一方设置就够了。",
  ],
  "Free account at ExpressTURN": ["Cuenta gratuita en ExpressTURN", "ExpressTURN 免费账户"],
  "TURN server": ["Servidor TURN", "TURN 服务器"],
  Username: ["Usuario", "用户名"],
  Password: ["Contraseña", "密码"],
  "Test the server": ["Probar el servidor", "测试服务器"],
  "Testing…": ["Probando…", "正在测试…"],
  "Works.": ["Funciona.", "可以使用。"],
  "Wrong username or password.": ["Usuario o contraseña incorrectos.", "用户名或密码错误。"],
  "No answer from this server.": ["Este servidor no responde.", "服务器没有响应。"],
  "Your browser doesn’t accept this address.": ["Tu navegador no acepta esta dirección.", "浏览器不接受这个地址。"],
  "Enter a server first.": ["Escribe primero un servidor.", "请先输入服务器。"],
  "Hide my internet address: always use this server": [
    "Ocultar mi dirección de internet: usar siempre este servidor",
    "隐藏我的网络地址：始终使用这个服务器",
  ],
  "When I share: smooth movement instead of sharp text": [
    "Cuando comparto: movimiento fluido en vez de texto nítido",
    "共享时：优先画面流畅，而不是文字清晰",
  ],
  Save: ["Guardar", "保存"],
  "A server address can’t contain spaces.": ["La dirección de un servidor no puede tener espacios.", "服务器地址不能包含空格。"],
  "This server needs a username and a password.": ["Este servidor necesita usuario y contraseña.", "这个服务器需要用户名和密码。"],
  "“Hide my internet address” needs a server.": ["«Ocultar mi dirección de internet» necesita un servidor.", "“隐藏我的网络地址”需要服务器。"],
};

/** The language that somebody has chosen, or the first one of the browser that we know. */
function first() {
  let chosen = null;
  try {
    chosen = localStorage.getItem(PLACE);
  } catch {}
  const wishes = [chosen, ...(navigator.languages ?? [])].map((wish) => String(wish).slice(0, 2).toLowerCase());
  return wishes.find((wish) => wish in LANGUAGES) ?? "en";
}

let language = first();
export const current = () => language;

/** Everything that stands on the page now, so that it can change its language. */
const shown = new Map();

/** Says it in the language of the page. */
export function t(english, ...values) {
  if (english === "") return "";
  const words = WORDS[english];
  if (!words) console.error(`No translation: ${english}`);
  const said = { es: words?.[0], zh: words?.[1] }[language] ?? english;
  return said.replace(/\{(\d)\}/g, (_, at) => values[at]);
}

/** Writes it into an element. */
export function put(target, english, ...values) {
  shown.set(target, [english, values]);
  const said = t(english, ...values);
  // The same words again would make screen readers repeat them.
  if (target.textContent !== said) target.textContent = said;
}

/** Names that are the same everywhere. */
const NAMES = ["BloodViewer", "Esc", "Tab", "Ctrl", "Alt", "Win", "Del", "←", "↑", "↓", "→"];

/** Takes over the English words that are written in a piece of index.html. */
export function adopt(piece) {
  const walker = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT, (node) =>
    node.parentElement?.closest("noscript, script, style, #language, [translate=no]") || !node.data.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  );
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const english = node.data.trim();
    if (!NAMES.includes(english)) put(node, english);
  }
}

export function begin() {
  adopt(document.body);
  document.documentElement.lang = LANGUAGES[language];
}

/** Changes the language of everything, and remembers it. */
export function change(to) {
  language = to;
  try {
    localStorage.setItem(PLACE, to);
  } catch {}
  document.documentElement.lang = LANGUAGES[language];
  for (const [target, [english, values]] of shown) {
    if (target.isConnected) put(target, english, ...values);
    else shown.delete(target);
  }
}
