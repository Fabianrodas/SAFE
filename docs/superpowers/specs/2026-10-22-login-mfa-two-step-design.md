# Diseño: login con MFA en dos pasos

## Contexto

SAFE ya valida el correo y la contraseña antes de exigir TOTP a las cuentas que tienen MFA habilitado. Cuando el backend responde `MFA_CODE_REQUIRED`, `LoginPage` activa el campo MFA, pero mantiene juntos correo, contraseña y código. Además, muestra “Ingresa el código de tu aplicación de autenticación” como una alerta roja. La pantalla parece indicar que las credenciales fallaron y no explica que el inicio de sesión avanzó a un segundo paso.

## Objetivo

Separar visualmente el inicio de sesión en credenciales y verificación MFA. Después de validar las credenciales, SAFE debe explicar con claridad que falta confirmar el acceso con el código de la aplicación autenticadora, sin presentar ese requisito como error.

## Alcance

- Cambiar únicamente la experiencia del login web para cuentas con MFA habilitado, tanto administradores como colaboradores.
- Mantener el contrato actual de `POST /auth/login` y el código de respuesta `MFA_CODE_REQUIRED`.
- En el primer paso, mostrar correo, contraseña, “Recuérdame”, recuperación de contraseña, acceso con Google y creación de cuenta como hoy.
- Al recibir `MFA_CODE_REQUIRED`, cambiar a un segundo paso dentro de la misma tarjeta de login.
- Mantener correo, contraseña y preferencia de “Recuérdame” en memoria para enviar la misma solicitud junto con el código TOTP. No persistir la contraseña en almacenamiento local o de sesión.
- Permitir regresar al primer paso para corregir las credenciales. Al volver, borrar el código MFA; conservar el correo y borrar la contraseña.
- En el paso MFA, permitir reintentar con un nuevo código después de un código inválido y explicar ese fallo como error de validación.

## Fuera de alcance

- Cambios al backend, tokens/challenges temporales o contratos de API.
- Cambios a MFA de enrolamiento, códigos de respaldo, passkeys, recuperación de cuenta o proveedores de identidad.
- Rediseño general de la pantalla de login, panel fotográfico, branding, textos promocionales u otros flujos de autenticación.

## Experiencia propuesta

1. La persona completa correo y contraseña en la pantalla actual y presiona “Ingresar”.
2. Si el login termina con éxito, el flujo actual navega a la ruta correspondiente.
3. Si el backend responde `MFA_CODE_REQUIRED`, el formulario pasa al paso “Verificación en dos pasos”. No se muestra una alerta de error para este requisito esperado.
4. El segundo paso explica: “Ingresa el código de 6 dígitos de tu aplicación de autenticación para continuar”. Muestra únicamente el campo de código, con teclado numérico, autocompletado OTP, límite de seis dígitos y foco inicial.
5. La acción principal cambia a “Verificar e ingresar” y refleja el estado de carga durante el envío. El envío sigue llamando el callback existente con correo, contraseña, opción “Recuérdame” y código MFA.
6. Si el código no es válido, se conserva el paso MFA, se limpia el campo y se presenta el mensaje como error asociado a la verificación. No se vuelve a mostrar el formulario de contraseña.
7. “Volver al inicio de sesión” regresa al paso inicial, conserva el correo, borra contraseña y código y restablece los controles de contraseña. Las opciones de recuperación, Google y registro solo aparecen en el primer paso.
8. La cuenta sin MFA conserva el comportamiento actual en un único envío y nunca ve el paso MFA.

La tarjeta, la composición de dos columnas y el panel de marca se conservan. El cambio de paso puede usar una transición breve si respeta la preferencia de movimiento reducido del sistema; no debe retrasar el foco ni la interacción.

## Componentes y límites

- `LoginPage` administra el estado de paso y las credenciales que deben permanecer en memoria durante el login.
- `loginWithPassword` y `loginAccount` conservan su comportamiento y payload; el mismo callback se invoca una segunda vez con el código TOTP.
- El reconocimiento de `MFA_CODE_REQUIRED` cambia el paso sin asignarlo a `formError`.
- El backend y el contrato de `onIngresar` no requieren cambios.

## Accesibilidad y estados de error

- El título identifica el paso MFA y el texto de apoyo indica qué código ingresar.
- El campo tiene etiqueta visible, `inputMode="numeric"`, `autoComplete="one-time-code"`, patrón de seis dígitos y máximo de seis caracteres.
- Al cambiar de paso, el foco llega al campo MFA; al volver, llega al campo de correo.
- Los errores de código se anuncian con `role="alert"` y están vinculados al paso/campo correspondiente.
- Los errores de contraseña, conectividad y otros fallos del login permanecen visibles y siguen usando el tratamiento de error existente.
- Los controles conservan estados accesibles de carga y deshabilitado para evitar envíos duplicados.

## Verificación de aceptación

- Una cuenta sin MFA inicia sesión con el mismo flujo y payload que antes.
- Una cuenta con MFA ve solo credenciales antes de enviar el primer login.
- Ante `MFA_CODE_REQUIRED`, aparece el paso MFA sin una alerta roja de “falta código” y sin volver a mostrar correo, contraseña ni opciones ajenas a la verificación.
- El segundo envío incluye correo, contraseña, preferencia de “Recuérdame” y código TOTP.
- Un TOTP inválido mantiene el paso MFA, limpia el código y comunica el error como tal.
- Volver al login limpia contraseña y código, conserva correo y permite iniciar otra vez.
- Un TOTP válido completa el login y conserva la navegación actual.
- La interacción funciona en móvil y escritorio, con foco visible y sin errores de consola.
