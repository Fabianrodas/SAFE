# Login MFA Two-Step Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task with review checkpoints. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Present MFA as a clear second login step after the backend accepts email and password.

**Architecture:** Keep the existing `LoginPage` state owner, `onIngresar` callback, and `/auth/login` contract. The component switches from a credentials view to an MFA view on `MFA_CODE_REQUIRED`; it resubmits the in-memory credentials, remember-me preference, and TOTP code. No backend changes or new dependencies are needed.

**Tech Stack:** React 18, TypeScript, Tailwind CSS, existing Vitest/Testing Library component suite, Vite.

## Global Constraints

- Mantener el contrato actual de `POST /auth/login` y el código de respuesta `MFA_CODE_REQUIRED`.
- No persistir la contraseña en almacenamiento local o de sesión.
- Aplicar el mismo flujo a administradores y colaboradores.
- Conservar el diseño de la tarjeta, la composición de dos columnas y el panel de marca.
- La cuenta sin MFA conserva el comportamiento actual en un único envío y nunca ve el paso MFA.
- Volver al inicio conserva correo, borra contraseña y código, y restablece los controles de contraseña.
- Errores de contraseña, conectividad y otros errores de login mantienen el tratamiento actual.

---

## Mapa de archivos

- `frontend/src/components/LoginPage.tsx`: controla el paso actual, conserva las credenciales solo en memoria y presenta el formulario de credenciales o el de MFA.
- `frontend/src/components/LoginPage.test.tsx`: consultar para conocer los estados actuales del login; fuera del alcance de modificación de esta tarea.
- `frontend/src/routes/public.tsx`: mantiene el callback y el destino de navegación después de un login exitoso; no requiere cambios previstos.
- `frontend/src/api/public.ts`: mantiene el payload actual `{ correo, password, recordarme, mfa_code }`; no requiere cambios previstos.

## Tarea 1: separar visualmente credenciales y MFA

**Archivos:**

- Modificar: `frontend/src/components/LoginPage.tsx`
- Consultar: `frontend/src/routes/public.tsx`, `frontend/src/api/public.ts`

**Interfaz existente que se conserva:**

- `onIngresar(correo: string, password: string, recordarme: boolean, mfaCode?: string): Promise<void>`
- `loginWithPassword` vuelve a llamar a `loginAccount` y navega únicamente cuando el backend valida el login.

- [ ] **Paso 1: Mantener estado separado para error y paso esperado de MFA.** Al capturar `ApiRequestError` con `code === 'MFA_CODE_REQUIRED'`, activar el paso MFA, limpiar `formError` y retornar sin mostrar una alerta. Para otros errores, mantener el tratamiento actual.
- [ ] **Paso 2: Renderizar el primer paso solo con credenciales.** Cuando `requiresMfa` sea falso, mostrar correo, contraseña, “Recuérdame”, recuperación, botón “Ingresar”, opción Google y enlace de creación de cuenta.
- [ ] **Paso 3: Renderizar el segundo paso sin credenciales ni opciones ajenas a MFA.** Cuando `requiresMfa` sea verdadero, mostrar el título “Verificación en dos pasos”, una explicación de que se requiere el código de seis dígitos de la aplicación autenticadora y el campo TOTP solamente.
- [ ] **Paso 4: Adaptar la acción y el envío al paso actual.** En MFA, el botón debe decir “Verificar e ingresar”; conserva `submitting` y vuelve a llamar `onIngresar(correo, password, recordarme, mfaCode)`. En el primer paso, el callback recibe `undefined` como cuarto argumento.
- [ ] **Paso 5: Revisar el diff y el estado visual en el navegador.** Confirmar que la tarjeta conserva la composición existente y que ninguna credencial aparece en el segundo paso.
- [ ] **Paso 6: Registrar el checkpoint de la tarea.** Crear un commit enfocado: `feat(auth): separar login y verificacion MFA`.

**Revisión entre tareas:** presentar el flujo de ambas pantallas y el diff para revisar antes de continuar con la navegación de regreso, manejo de errores MFA y foco.

## Tarea 2: recuperación del flujo, foco y verificación de compilación

**Archivos:**

- Modificar: `frontend/src/components/LoginPage.tsx`
- Consultar: `frontend/src/components/LoginPage.test.tsx`

- [ ] **Paso 1: Añadir navegación de regreso al primer paso.** El control “Volver al inicio de sesión” aparece en el paso MFA; al activarlo, conserva `correo`, limpia `password` y `mfaCode`, resetea `showPassword` y `formError`, y vuelve a credenciales.
- [ ] **Paso 2: Manejar errores de código inválido dentro del paso MFA.** Si el segundo envío falla con `MFA_INVALID_CODE`, limpiar `mfaCode` y mostrar el mensaje existente como alerta de error sin cambiar `requiresMfa`. Para cualquier error recuperable del callback, mantener el paso MFA y el patrón actual de mensaje.
- [ ] **Paso 3: Ajustar el campo TOTP para autocompletado y entrada numérica.** Mantener etiqueta visible, `inputMode="numeric"`, `autoComplete="one-time-code"`, `pattern="[0-9]{6}"`, `maxLength={6}` y filtrado de caracteres no numéricos.
- [ ] **Paso 4: Mover el foco al cambiar de paso.** Usar referencias de campo y un efecto acotado al cambio de paso para enfocar MFA al entrar y correo al regresar. Respetar el foco visible y no introducir una transición que retrase la interacción.
- [ ] **Paso 5: Revisar responsive y teclado en local.** Confirmar los dos estados en escritorio y móvil; verificar navegación por teclado, etiqueta, foco y mensajes. Un código incorrecto no debe regresar al formulario de contraseña; volver sí debe limpiarla.
- [ ] **Paso 6: Ejecutar compilación del frontend.** Desde `frontend/`, ejecutar `npm run build`; resolver errores de TypeScript o Vite antes del commit. No cambiar backend, API ni componentes de marca.
- [ ] **Paso 7: Registrar el checkpoint final.** Crear un commit enfocado: `fix(auth): pulir verificacion MFA del login`.

**Criterios para cerrar la tarea:**

- La cuenta sin MFA conserva el login de un paso.
- `MFA_CODE_REQUIRED` cambia a una pantalla MFA explicativa, sin alerta roja de requisito pendiente.
- El segundo envío conserva correo, contraseña y “Recuérdame”, y agrega el TOTP.
- El código inválido deja a la persona en MFA y anuncia el error.
- Volver conserva el correo, limpia contraseña/código y devuelve el foco al campo de correo.
- Un MFA correcto conserva el destino de navegación actual.
- La compilación de frontend finaliza correctamente.
