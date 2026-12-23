# Umbral

Bloqueador de distracciones para Windows. Cuando abrís un programa o sitio bloqueado, Tilo (un búho) te pregunta si querés entrar. Para pasar hay que resolver un desafío; desistir es un clic.

## Qué hace
- Bloquea programas (los minimiza) y sitios (con una extensión para Chrome y Edge).
- Desafíos: respirar, escribir el motivo, cuentas y series. La dificultad sube con los desbloqueos del día.
- Bloqueo manual, sesiones de foco y turnos automáticos.
- 3 pases de emergencia por mes.
- Con el bloqueo activo, aflojar las reglas o salir también pide desafío.
- Datos solo en tu PC (`%APPDATA%\Umbral\umbral.json`).

## Instalación
1. Ejecutá `Umbral-Setup-0.1.0.exe`. No está firmado: si Windows muestra SmartScreen, "Más información" y "Ejecutar de todas formas".
2. Umbral se abre y queda en la bandeja del sistema.
3. Para bloquear sitios: en `chrome://extensions` o `edge://extensions`, activá el Modo de desarrollador, "Cargar descomprimida" y elegí la carpeta que muestra Umbral en Ajustes.

Para desinstalar: Configuración de Windows > Aplicaciones > Umbral.

## Límites conocidos
- Es fricción, no un candado: se puede cerrar desde el Administrador de tareas o desactivar la extensión.
- Si la app está cerrada, la extensión no bloquea nada.
- Programas abiertos como administrador pueden no minimizarse.
- Las apps de Microsoft Store que corren dentro de `ApplicationFrameHost.exe` no se pueden bloquear.
- Modo incógnito: hay que permitir la extensión a mano.

## Desarrollo
Requiere Node.js 22.

    npm install
    npm start       # ejecutar
    npm test        # pruebas de la lógica
    npm run dist    # generar el instalador

Electron + JavaScript; `koffi` para la API de Windows. La lógica (`src/core.js`, `src/controller.js`) no depende de Electron.

Para `npm run dist` hace falta NSIS instalado (`makensis` en el PATH).
