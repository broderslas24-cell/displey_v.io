# Servidor multimedia de Veneces

Este servidor independiente guarda los videos en `server/uploads`, mantiene sus datos en `server/data.json` y ofrece un panel de administración y una API para la plantilla.

## Preparar

Necesitas Node.js 18 o posterior. Abre PowerShell en esta carpeta (`VENECES/server`) y ejecuta:

```powershell
Copy-Item .env.example .env
```

Edita `.env` y cambia `MOVIE_ADMIN_KEY` por una clave privada de al menos 16 caracteres. Después instala y arranca el servidor:

```powershell
npm install
npm start
```

Abre el panel en <http://127.0.0.1:3000>. La primera vez, escribe la clave configurada en `.env`. Desde el panel puedes subir videos con título, género, año, descripción y portada; editar sus datos; reproducirlos y eliminarlos. El botón **Ver catálogo** abre <http://127.0.0.1:3000/catalogo.html>, donde puedes ver y descargar videos de tu biblioteca.

## Conectar la plantilla

Abre `cineflix-plantilla.html`, despliega el menú del perfil y selecciona **Servidor de videos**. Usa `http://127.0.0.1:3000` y pulsa **Conectar y cargar**. La dirección queda guardada en el navegador y los títulos del servidor aparecen al principio del catálogo. Al pulsar reproducir, el video se transmite desde el servidor con soporte de rangos para adelantar y retroceder.

## Alcance y formatos

El servidor escucha solo en `127.0.0.1`, así que funciona desde el mismo equipo. Los archivos pueden ocupar hasta 20 GB cada uno. Aunque se admiten archivos cuyo navegador identifica como video, la reproducción real depende de los códecs que soporte ese navegador; MP4 con H.264 y WebM suelen funcionar mejor.

Los videos se almacenan localmente y no se borran al cerrar el servidor. El botón **Eliminar** borra el registro y los archivos asociados. Haz copias de `uploads` y `data.json` para conservar la biblioteca. No subas contenido que no tengas derecho a distribuir.

## Buscar películas públicas

En el catálogo puedes buscar registros de películas en Internet Archive, abrir su ficha y descargar archivos de video disponibles. Internet Archive no garantiza el estado de copyright de cada elemento; revisa la licencia y confirma que puedes descargarlo antes de usarlo. Para mostrar en la plantilla un archivo descargado, súbelo desde **Administrar videos**; la plantilla se conecta al servidor local y lo incorpora a su catálogo.
