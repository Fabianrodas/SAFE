# Diseño: enrolamiento MFA mediante QR

## Contexto

SAFE ya usa TOTP y la API de enrolamiento devuelve tanto el secreto manual como un URI `otpauth://`. Hoy los formularios de enrolamiento de administradores y colaboradores muestran el secreto como texto para que la persona lo copie en su aplicación autenticadora. Esto es incómodo y propenso a errores, especialmente al configurar una cuenta administrativa.

## Objetivo

Permitir que una persona agregue SAFE a una aplicación TOTP escaneando un QR, y confirme el enrolamiento con el código de seis dígitos que genera esa aplicación.

## Alcance

- Aplicar el mismo patrón en el enrolamiento MFA obligatorio de administradores y en la configuración MFA de colaboradores.
- El flujo administrativo usa `AdminMfaSettings`, que comparte el enrolamiento de `CollaboratorMfaSettings`; el QR debe cubrir ambos perfiles.
- Generar el QR dentro del navegador a partir del `otpauth_uri` que ya entrega la API.
- Mostrar instrucciones breves para escanear el QR y dejar el campo de confirmación de seis dígitos como paso final.
- Conservar el secreto como alternativa manual, inicialmente plegada y disponible para quien no pueda escanear el QR o esté configurando SAFE desde el mismo teléfono.
- Mantener el comportamiento actual de activar MFA, cerrar la sesión al completar el enrolamiento y solicitar un nuevo inicio de sesión.

## Fuera de alcance

- Cambios a TOTP, almacenamiento/cifrado del secreto, endpoints o contratos del backend.
- Cambios al desafío TOTP de inicio de sesión o a las reglas de autorización administrativa.
- Cambios al enrolamiento de MFA de empresas en `ConfiguracionScreen`.
- Recuperación de cuenta, códigos de respaldo, passkeys o cambios a otros flujos de autenticación.

## Experiencia propuesta

1. La persona confirma su contraseña actual; para el enrolamiento administrativo conserva las restricciones existentes.
2. SAFE solicita el enrolamiento y recibe `secret` y `otpauth_uri`.
3. SAFE muestra un QR generado localmente desde `otpauth_uri`, junto con instrucciones para abrir una app autenticadora, añadir una cuenta y escanearlo.
4. Un control plegable «No puedo escanear el QR» revela la clave manual existente.
5. La persona escribe el código de seis dígitos y activa MFA. Los errores de código conservan visible el QR y el formulario para permitir reintentar.
6. Si cancela, se descarta el estado de enrolamiento de la interfaz como en el comportamiento actual.

El QR y el URI contienen el secreto TOTP. El navegador debe generarlo localmente; no se enviará el secreto a servicios externos, URLs de terceros, telemetría ni logs.

## Enfoques considerados

1. **QR local en el frontend (recomendado):** usa `otpauth_uri` existente, evita viajes al backend y mantiene el secreto en el mismo origen de la sesión. Requiere una dependencia pequeña para generar QR.
2. **Servicio remoto para generar QR:** reduce el código frontend, pero expondría el secreto a un tercero y agrega dependencia de red; se descarta.
3. **Solo copiar la clave manual:** requiere el menor cambio, pero no resuelve la fricción principal expresada por la usuaria; se descarta.

## Componentes y límites

- Un componente frontend compartido presentará el QR, las instrucciones y el respaldo manual.
- `AdminMfaSettings` y `CollaboratorMfaSettings` conservarán sus acciones actuales y compartirán el componente de enrolamiento con QR. La configuración MFA de empresas queda fuera de este cambio.
- La función de API `setupMfa` y el contrato `MfaSetupResponse` permanecen sin cambios.

## Accesibilidad y fallos

- El QR tendrá una descripción accesible y un tamaño suficiente para escanearlo.
- La alternativa manual seguirá siendo navegable por teclado y legible por tecnologías de asistencia.
- Si el renderizado del QR falla, la persona podrá revelar y usar la clave manual; se mostrará un mensaje claro y no se bloqueará el enrolamiento.
- Si el backend rechaza el código, se conserva el setup visible y se anuncia el error con el patrón accesible existente.

## Verificación de aceptación

- Ambos flujos muestran un QR a partir de su `otpauth_uri` y no muestran la clave manual de entrada.
- El respaldo revela el secreto correcto y puede usarse con el mismo código de seis dígitos.
- Un fallo al generar el QR deja disponible la alternativa manual.
- Los errores de confirmación permiten reintentar sin reiniciar el enrolamiento.
- Cancelar, activar MFA, cerrar sesión y volver a iniciar sesión mantienen su comportamiento existente.
- Las pruebas de frontend cubren el componente compartido y los flujos de administrador y colaborador; el build de frontend queda limpio.
