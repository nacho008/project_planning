# Plan de obra

Planificador de obra: Gantt, dependencias, contratistas y avisos. HTML y JavaScript sin compilación, publicado en Vercel, con base de datos y usuarios en Supabase.

- `core.js`: cálculo de fechas. `app.js`: pantalla. `store.js`: inicio de sesión y guardado en Supabase.
- `config.js`: dirección y clave pública de Supabase.
- `supabase/schema.sql`: tablas y permisos.
- `node test/core.test.js`: pruebas del cálculo.

## Puesta en marcha

### 1. Supabase
1. Creá un proyecto (región São Paulo si está disponible).
2. En **SQL Editor**, pegá todo `supabase/schema.sql` y ejecutalo una vez.
3. En **Authentication**, desactivá que se registren usuarios nuevos ("Allow new users to sign up"). Así entra solo quien vos des de alta.
4. En **Authentication > Users**, creá un usuario por persona con su correo y marcalo como confirmado ("Auto Confirm User").
5. Copiá la dirección del proyecto y la clave pública ("publishable" o "anon") en `config.js`. Nunca la "secret" ni la "service_role".

### 2. Vercel
1. **Add New > Project** e importá este repositorio. No hace falta configurar nada más.
2. Copiá la dirección que te da.
3. En Supabase, **Authentication > URL Configuration**, poné esa dirección en "Site URL" y también, terminada en `/`, en "Redirect URLs".

### 3. Entrar con Google (opcional)
1. En Google Cloud, creá un proyecto y configurá la pantalla de consentimiento.
2. Creá un "OAuth client ID" de tipo "Web application". En "Authorized redirect URIs" poné la "Callback URL" que muestra Supabase en **Authentication > Providers > Google** (`https://TU-PROYECTO.supabase.co/auth/v1/callback`).
3. Pegá el Client ID y el Client Secret en esa pantalla de Supabase y activá Google. El secreto va solo ahí, nunca en este repositorio.
4. El botón "Entrar con Google" aparece solo. Funciona para los correos dados de alta en el paso 1.4.

## Permisos
Cada obra tiene un dueño (quien la crea), que suma personas en **Ajustes > Equipo y permisos** como "Puede editar" o "Solo puede ver". Los permisos los aplica la base, no la pantalla.

Si dos personas cambian la misma tarea a la vez, queda el último cambio.
