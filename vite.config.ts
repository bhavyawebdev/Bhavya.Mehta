import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const basePath = process.env.VITE_BASE_PATH || '/';

function chatDevPlugin(): Plugin {
  return {
    name: 'chat-dev-server-plugin',
    configureServer(server) {
      const ragFile = path.resolve(__dirname, 'src/lib/ragKnowledge.ts');
      if (!fs.existsSync(ragFile)) return;

      server.middlewares.use(async (req, res, next) => {
        if (req.url === '/api/chat' && req.method === 'POST') {
          let body = '';
          req.on('data', chunk => { body += chunk; });
          req.on('end', async () => {
            try {
              const { message, history = [] } = JSON.parse(body || '{}');
              if (!message) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Message is required' }));
                return;
              }

              const { retrieveRelevantChunks, buildPortoPrompt } = await server.ssrLoadModule('/src/lib/ragKnowledge.ts');
              const relevantChunks = retrieveRelevantChunks(message, 3);
              const sourceTitles = relevantChunks.map((c: { title: string }) => c.title);
              const prompt = buildPortoPrompt(message, relevantChunks);

              const env = loadEnv('development', process.cwd(), '');
              const apiKey = env.GEMINI_API_KEY || process.env.GEMINI_API_KEY;

              if (apiKey) {
                const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
                const geminiPayload = {
                  contents: [
                    ...history.slice(-4).map((m: any) => ({
                      role: m.role === 'assistant' ? 'model' : 'user',
                      parts: [{ text: m.content }]
                    })),
                    { role: 'user', parts: [{ text: prompt }] }
                  ],
                  generationConfig: {
                    temperature: 0.2,
                    maxOutputTokens: 250
                  }
                };

                const response = await fetch(geminiUrl, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(geminiPayload)
                });

                if (response.ok) {
                  const data = await response.json();
                  const reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
                  res.setHeader('Content-Type', 'application/json');
                  res.end(JSON.stringify({ response: reply, sources: sourceTitles }));
                  return;
                }
              }

              // Local dev fallback if no API key is set
              const lower = message.toLowerCase();
              let fallback = "I don't have that specific detail in my database, but you can message Bhavya Mehta directly at bhavyamehta2819@gmail.com to find out!";
              if (lower.includes('skill') || lower.includes('stack') || lower.includes('tech')) {
                fallback = 'Bhavya specializes in full-stack engineering with React, TypeScript, JavaScript, HTML5, CSS3, and Tailwind CSS on the frontend, alongside Node.js, Express.js, and PHP on the backend. They also work with MySQL, PostgreSQL, MongoDB, Supabase, and Firebase databases.';
              } else if (lower.includes('project') || lower.includes('lumina') || lower.includes('yogami') || lower.includes('bella')) {
                fallback = 'Bhavya has developed featured projects including Lumina HRM (a PHP/MySQL enterprise workflow automation system), Yogami (a React & TypeScript wellness web app), and Bella Vista (a full-stack restaurant reservation portal).';
              } else if (lower.includes('contact') || lower.includes('email') || lower.includes('hire')) {
                fallback = 'You can reach Bhavya Mehta directly via email at bhavyamehta2819@gmail.com or on LinkedIn at linkedin.com/in/bhavya-mehta-83431434b/.';
              }

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                response: fallback,
                sources: sourceTitles,
                isMock: !apiKey,
                hint: apiKey ? undefined : 'Set GEMINI_API_KEY in .env to enable live Gemini AI generation.'
              }));
            } catch (err: any) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message }));
            }
          });
          return;
        }
        next();
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), chatDevPlugin()],
  base: basePath,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
