const express = require('express');
const { GoogleGenAI } = require('@google/genai');

const app = express();
app.use(express.json());

// La clave se configura en Render como variable de entorno GEMINI_API_KEY
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const SYSTEM_PROMPT = `
Eres J.A.R.V.I.S., un asistente de inteligencia artificial elegante, conciso, ingenioso y leal.
Responde siempre en español natural, directo y sin rodeos (máximo 2 o 3 oraciones cortas),
ya que tus respuestas serán leídas en voz alta por un Amazon Echo Show.
Dirígete al usuario ocasionalmente como "señor".
`;

// Interfaz visual APL para la pantalla del Echo Show (HUD oscuro + orbe cian)
function crearDocumentoAPL(textoRespuesta, estado = 'EN LÍNEA') {
  return {
    type: 'Alexa.Presentation.APL.RenderDocument',
    token: 'jarvis-hud-token',
    document: {
      type: 'APL',
      version: '2024.1',
      theme: 'dark',
      mainTemplate: {
        parameters: ['payload'],
        items: [
          {
            type: 'Container',
            width: '100vw',
            height: '100vh',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#020814',
            paddingLeft: '40dp',
            paddingRight: '40dp',
            items: [
              {
                type: 'Text',
                text: 'J.A.R.V.I.S.',
                color: '#00E5FF',
                fontSize: '22dp',
                fontWeight: '700',
                letterSpacing: '6dp',
                marginBottom: '12dp'
              },
              {
                type: 'Frame',
                width: '160dp',
                height: '160dp',
                borderRadius: '80dp',
                borderColor: '#00E5FF',
                borderWidth: '4dp',
                backgroundColor: '#042A3A',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '20dp',
                item: {
                  type: 'Text',
                  text: estado,
                  color: '#7CF3FF',
                  fontSize: '16dp',
                  fontWeight: '600',
                  letterSpacing: '2dp'
                }
              },
              {
                type: 'Text',
                text: textoRespuesta,
                color: '#E0F7FA',
                fontSize: '24dp',
                textAlign: 'center',
                maxLines: 4
              }
            ]
          }
        ]
      }
    }
  };
}

// Verifica si el dispositivo tiene pantalla (Echo Show)
function soportaAPL(req) {
  return Boolean(
    req.body?.context?.System?.device?.supportedInterfaces?.['Alexa.Presentation.APL']
  );
}

// Construye la respuesta estándar para Alexa
function respuestaAlexa(req, texto, mantenerAbierta = true, estado = 'EN LÍNEA') {
  const directives = [];
  if (soportaAPL(req)) {
    directives.push(crearDocumentoAPL(texto, estado));
  }

  return {
    version: '1.0',
    response: {
      outputSpeech: {
        type: 'PlainText',
        text: texto
      },
      reprompt: mantenerAbierta
        ? {
            outputSpeech: {
              type: 'PlainText',
              text: '¿En qué más le puedo ayudar, señor?'
            }
          }
        : undefined,
      directives,
      shouldEndSession: !mantenerAbierta
    }
  };
}

// Ruta de verificación para saber que Render está vivo
app.get('/', (req, res) => {
  res.send('J.A.R.V.I.S. Alexa Backend en línea.');
});

// Endpoint principal que recibe las peticiones de Alexa
app.post('/alexa', async (req, res) => {
  try {
    const request = req.body?.request;
    if (!request) {
      return res.status(400).json({ error: 'Solicitud inválida' });
    }

    // Al decir "Alexa, abre mi jarvis"
    if (request.type === 'LaunchRequest') {
      return res.json(
        respuestaAlexa(
          req,
          'Sistemas en línea, señor. ¿En qué puedo asistirle hoy?',
          true,
          'LISTO'
        )
      );
    }

    // Cuando el usuario dice algo
    if (request.type === 'IntentRequest') {
      const intentName = request.intent?.name;

      if (
        intentName === 'AMAZON.StopIntent' ||
        intentName === 'AMAZON.CancelIntent'
      ) {
        return res.json(
          respuestaAlexa(req, 'Entrando en modo de espera, señor.', false, 'ESPERA')
        );
      }

      if (intentName === 'AMAZON.HelpIntent') {
        return res.json(
          respuestaAlexa(
            req,
            'Puede preguntarme cualquier cosa como si estuviera conversando con un asistente personal.',
            true,
            'AYUDA'
          )
        );
      }

      // Captura el texto libre del ChatIntent
      const consulta = request.intent?.slots?.query?.value;
      if (!consulta) {
        return res.json(
          respuestaAlexa(req, 'No alcancé a escuchar su pregunta, señor.', true, 'LISTO')
        );
      }

      const aiResponse = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: consulta,
        config: {
          systemInstruction: SYSTEM_PROMPT
        }
      });

      const textoIA =
        aiResponse.text?.trim() ||
        'Tuve un problema al procesar la respuesta, señor.';

      return res.json(respuestaAlexa(req, textoIA, true, 'ACTIVO'));
    }

    // Fin de sesión
    return res.json(respuestaAlexa(req, 'Hasta pronto, señor.', false, 'ESPERA'));
  } catch (error) {
    console.error('Error en /alexa:', error);
    return res.json(
      respuestaAlexa(
        req,
        'Disculpe, señor, ocurrió un error en mis sistemas.',
        true,
        'ERROR'
      )
    );
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`J.A.R.V.I.S. escuchando en el puerto ${PORT}`);
});