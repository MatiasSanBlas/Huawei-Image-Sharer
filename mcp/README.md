# Huawei Image Sharer para asistentes

Conectá el cliente que aloja el modelo a Huawei Image Sharer. Después podés pedirle, por ejemplo, “Mostrame los Windows Server 2022 sin SQL en Argentina”. El asistente interpreta el pedido y llama a las herramientas del servidor.

## Conectar un cliente

1. Abrí el panel de Huawei Image Sharer con una cuenta de administrador aprobada. Solo los administradores pueden generar o renovar sus propios tokens MCP. En la instalación local usá [el panel](http://127.0.0.1:3000/dashboard).
2. Entrá en **MCP**, copiá la URL y elegí **Solo consultar imágenes** para empezar. **Consultar y compartir imágenes** permite dar acceso real a terceros.
3. Generá un token por cliente. Guardalo en la configuración privada de ese cliente. Nunca lo pegues en una conversación ni lo incluyas en archivos compartidos. Usá solo clientes de confianza que puedan recibir los datos del catálogo.
4. Elegí una plantilla de la tabla. Conservá tus otros servidores al combinar configuraciones. Reemplazá la URL de ejemplo por la del panel. Reiniciá la conexión y comprobá que aparezca `list_images`.

| Cliente | Configuración |
| --- | --- |
| [Codex](https://developers.openai.com/codex/mcp/) | Agregá [codex.toml](codex.toml) a `~/.codex/config.toml`. Definí `HIS_MCP_TOKEN` en el entorno del proceso con el token sin el prefijo Bearer. Reiniciá Codex. |
| [VS Code](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) | Incorporá [vscode.json](vscode.json) a tu `mcp.json` de usuario. Ingresá el token sin prefijo en el campo privado cuando lo solicite. |
| [Claude Desktop y clientes stdio](https://modelcontextprotocol.io/docs/develop/connect-local-servers) | Con Node.js 22, descargá `huawei-mcp.mjs` desde el panel o extraelo del ZIP. Usá [stdio.json](stdio.json) en la configuración local del cliente, con la ruta absoluta al archivo y tu token. Si el cliente lo permite, usá su almacén de secretos. |
| Otros clientes [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) | Configurá la URL del panel y la cabecera `Authorization: Bearer <token>`. Si hay un campo específico para el token Bearer, ingresá solo el token. |

La aplicación tiene que estar en ejecución, también con el adaptador stdio. La dirección `127.0.0.1` sirve cuando el cliente se ejecuta en la misma computadora. Para otros equipos o servicios en la nube, usá un despliegue HTTPS accesible desde el cliente. El servidor acepta solicitudes sin cabecera Origin o con el mismo origen. Los clientes que exigen OAuth o que no admiten MCP con Bearer ni stdio requieren otra integración.

## Pedidos para probar

- “Compará las imágenes Windows Server Datacenter disponibles en Chile y Argentina. Avisame si falla alguna región”.
- “¿Cuáles tienen SQL y cuáles no? Mostrame el nombre, el ID y la región”.
- “Prepará el envío de la imagen que elegí al proyecto <ID completo>. Mostrame el destino antes de compartir”.
- Tras verificar los datos, “Confirmo ese envío. Indicame el resultado por imagen”.

## Qué permisos otorgás

- `list_images` consulta imágenes privadas activas del catálogo permitido. Filtra por región, palabras del nombre, sistema o ID, año, edición y SQL. Los últimos tres se infieren del nombre o versión como en el panel.
- `preview_share` valida hasta 32 imágenes y un destino de tipo proyecto, cuenta o URN de unidad organizativa. Solo comprueba el formato del destino. No verifica quién es su titular.
- `share_images` exige el mismo token, selección en el mismo orden, destino, código de vista previa vigente por cinco minutos y `confirmed: true`. Revalida el catálogo y usa el registro de envíos de la aplicación.

**Activá la aprobación manual de `share_images` en tu cliente.** El modelo puede enviar el indicador de confirmación por sí mismo. El código vincula los datos, puede reutilizarse durante su vigencia y no demuestra que una persona haya autorizado la operación. Si se pierde la respuesta o hay un fallo parcial, verificá el resultado en Huawei antes de reintentar.

Los tokens vencen a los 30 días y siguen vigentes al cerrar sesión. El servidor verifica la aprobación de la cuenta en cada solicitud. Para renovar, generá otro token y reemplazalo en el cliente. No hay revocación individual. Si un token se filtra, avisá al administrador para bloquear la cuenta o rotar la clave global.

## Instalación del servidor desde el repositorio

Si ya tenés un panel funcionando con MCP habilitado, solo necesitás la configuración de cliente. El ZIP contiene exclusivamente el adaptador, esta guía y las plantillas.

Con la configuración de Supabase y Huawei de la aplicación ya instalada, ejecutá desde la raíz del proyecto con Node.js 22.

```sh
npm ci
npm run mcp:setup
npm run build
node node_modules/next/dist/bin/next start --hostname 127.0.0.1
```

El comando de configuración crea `MCP_SIGNING_KEY` en `.env.local` si falta. Para un despliegue, configurá una clave privada propia de 32 bytes aleatorios codificados como 64 caracteres hexadecimales en todas las instancias. No uses el prefijo `NEXT_PUBLIC_`. Rotarla invalida todos los tokens y vistas previas. No se requieren cambios de esquema en Supabase.

Ejecutá `npm run test:mcp` para probar ambos transportes con Huawei y Supabase simulados. Un POST sin credenciales devuelve 401, una cuenta sin aprobación devuelve 403 y una clave de firma ausente o inválida devuelve 503. Abrir la URL MCP en un navegador con GET devuelve 405.
