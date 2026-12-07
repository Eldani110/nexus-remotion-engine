export function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: "3.0.3",
    info: {
      title: "Remotion Render API",
      version: "1.0.0",
      description:
        "HTTP REST API para conectar agentes de IA a Remotion: listar composiciones, renderizar videos dinámicos (síncronos o en cola) y generar capturas (stills).",
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
        },
        apiKeyHeader: {
          type: "apiKey",
          in: "header",
          name: "X-API-Key",
        },
      },
      schemas: {
        RenderRequest: {
          type: "object",
          required: ["compositionId"],
          properties: {
            compositionId: {
              type: "string",
              example: "AgentVideo",
              description: "ID de la composición registrada en Remotion (ver GET /api/compositions).",
            },
            inputProps: {
              type: "object",
              additionalProperties: true,
              description: "Props JSON que recibe la composición.",
              example: {
                width: 1920,
                height: 1080,
                fps: 30,
                watermark: "Mi Agente IA",
                scenes: [
                  {
                    badge: "RESUMEN",
                    title: "Reporte Diario",
                    subtitle: "Generado automáticamente por API",
                    backgroundColor: "#0f172a",
                    accentColor: "#38bdf8",
                    textColor: "#f8fafc",
                    durationInSeconds: 3,
                  },
                ],
              },
            },
            codec: {
              type: "string",
              enum: ["h264", "h265", "vp8", "vp9", "gif", "mp3", "wav", "aac"],
              default: "h264",
            },
            imageFormat: {
              type: "string",
              enum: ["jpeg", "png"],
              default: "jpeg",
            },
            wait: {
              type: "boolean",
              default: false,
              description:
                "Si es true, espera a que termine el render y devuelve el job completado directamente. Si es false, responde 202 con jobId para hacer polling.",
            },
            webhookUrl: {
              type: "string",
              format: "uri",
              description:
                "URL opcional a la que se enviará un POST JSON cuando el render termine o falle.",
            },
          },
        },
        StillRequest: {
          type: "object",
          required: ["compositionId"],
          properties: {
            compositionId: {
              type: "string",
              example: "AgentVideo",
            },
            frame: {
              type: "integer",
              minimum: 0,
              default: 0,
            },
            inputProps: {
              type: "object",
              additionalProperties: true,
            },
            imageFormat: {
              type: "string",
              enum: ["png", "jpeg"],
              default: "png",
            },
            returnBase64: {
              type: "boolean",
              default: false,
            },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }, { apiKeyHeader: [] }],
    paths: {
      "/health": {
        get: {
          operationId: "healthCheck",
          summary: "Verificar estado del servidor Remotion API",
          security: [],
          responses: {
            "200": { description: "Servidor operativo" },
          },
        },
      },
      "/api/compositions": {
        get: {
          operationId: "listCompositions",
          summary: "Listar composiciones disponibles y sus defaultProps",
          responses: {
            "200": { description: "Listado de composiciones" },
          },
        },
      },
      "/api/renders": {
        get: {
          operationId: "listRenders",
          summary: "Listar trabajos de renderizado recientes",
          responses: {
            "200": { description: "Lista de jobs" },
          },
        },
        post: {
          operationId: "createRender",
          summary: "Crear un renderizado de video (asíncrono o síncrono con wait=true)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/RenderRequest" },
              },
            },
          },
          responses: {
            "200": { description: "Render completado (cuando wait=true)" },
            "202": { description: "Render encolado (cuando wait=false)" },
            "400": { description: "Parámetros inválidos" },
          },
        },
      },
      "/api/renders/{jobId}": {
        get: {
          operationId: "getRenderStatus",
          summary: "Consultar progreso y resultado de un render",
          parameters: [
            {
              name: "jobId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": { description: "Estado del job" },
            "404": { description: "Job no encontrado" },
          },
        },
        delete: {
          operationId: "cancelOrDeleteRender",
          summary: "Cancelar un render activo o eliminar un job finalizado",
          parameters: [
            {
              name: "jobId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": { description: "Job cancelado o eliminado" },
            "404": { description: "Job no encontrado" },
          },
        },
      },
      "/api/renders/{jobId}/download": {
        get: {
          operationId: "downloadRender",
          summary: "Descargar el archivo multimedia renderizado",
          parameters: [
            {
              name: "jobId",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": { description: "Archivo binario (video/audio/gif)" },
            "404": { description: "Archivo no disponible" },
          },
        },
      },
      "/api/stills": {
        post: {
          operationId: "renderStill",
          summary: "Renderizar un fotograma individual (PNG/JPEG)",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/StillRequest" },
              },
            },
          },
          responses: {
            "200": { description: "Imagen generada" },
          },
        },
      },
      "/api/rebuild": {
        post: {
          operationId: "rebuildBundle",
          summary: "Recompilar el bundle de Remotion tras cambios en src/",
          responses: {
            "200": { description: "Bundle actualizado" },
          },
        },
      },
    },
  };
}
