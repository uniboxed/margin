// A local Chat Completions server for e2e-brief.swift. Answer only the synthetic Settings question.
import { createServer } from 'node:http';

const server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString());
  const format = body.response_format;
  const valid = req.method === 'POST' && req.url === '/v1/chat/completions' && !req.headers.authorization
    && req.headers['content-type'] === 'application/json' && body.model === 'test:local' && body.stream === false
    && format?.type === 'json_schema' && format.json_schema?.strict === true
    && format.json_schema.schema?.properties?.ok?.type === 'boolean'
    && format.json_schema.schema.properties.word?.type === 'string'
    && body.messages?.[0]?.role === 'system' && body.messages[1]?.role === 'user'
    && body.messages[1].content.includes('"ready"');
  res.writeHead(valid ? 200 : 400, { 'Content-Type': 'application/json' });
  const message = { role: 'assistant', content: JSON.stringify({ ok: true, word: 'ready' }) };
  res.end(JSON.stringify(valid ? { choices: [{ finish_reason: 'stop', message }] } : { error: 'Unexpected request' }));
});
server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address !== 'string') console.log(address.port);
});
process.stdin.resume().on('end', () => server.close());
