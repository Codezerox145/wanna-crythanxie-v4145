const assert = require('node:assert/strict');
const ai = require('../commands/aiSuite');
(async () => {
  const arabic = String(await ai.detectlang.run({args:['مرحبا بك'],quotedText:null}));
  const spanish = String(await ai.detectlang.run({args:['hola','muchas','gracias'],quotedText:null}));
  assert.match(arabic, /Arabic/);
  assert.match(spanish, /Spanish/);
  console.log('Language detection tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
