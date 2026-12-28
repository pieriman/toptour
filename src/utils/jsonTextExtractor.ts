export type ExtractJsonObjectResult =
  | { ok: true; json: string; hadNoise: boolean }
  | { ok: false; error: string };

export type ParseJsonObjectResult =
  | { ok: true; value: unknown; hadNoise: boolean }
  | { ok: false; error: string };

/**
 * Strips optional markdown code fences (```json ... ```) and extracts the
 * outermost balanced JSON object ({ ... }) from free-form text (e.g. an AI
 * response containing introductory or closing commentary).
 */
export function extractJsonObjectText(rawInput: string): ExtractJsonObjectResult {
  const original = rawInput.trim();
  if (!original) {
    return {
      ok: false,
      error: "Incolla prima il testo o il JSON generato dall'AI.",
    };
  }

  let candidate = original;
  let hadNoise = false;

  // Prefer fenced markdown blocks if present (pick the first block containing '{')
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  let pickedFence: string | null = null;
  while ((match = fenceRegex.exec(original)) !== null) {
    const inner = match[1].trim();
    if (inner.includes('{')) {
      pickedFence = inner;
      break;
    }
  }
  if (pickedFence !== null) {
    candidate = pickedFence;
    hadNoise = true;
  } else if (/^```(?:json)?\s*/i.test(original)) {
    // Handle unclosed opening fence (e.g. user copied up to the closing fence or AI stopped early)
    candidate = original.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    hadNoise = true;
  }

  const startIdx = candidate.indexOf('{');
  if (startIdx === -1) {
    return {
      ok: false,
      error:
        'Nessun oggetto JSON trovato nel testo incollato: manca la parentesi graffa aperta "{" iniziale.',
    };
  }

  if (startIdx > 0) {
    hadNoise = true;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  let endIdx = -1;

  for (let i = startIdx; i < candidate.length; i += 1) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }

  if (inString) {
    return {
      ok: false,
      error:
        'Il testo JSON è incompleto: una stringa non è chiusa (mancano le virgolette finali e la parentesi "}"). Probabilmente la copia è stata troncata.',
    };
  }

  if (endIdx === -1 || depth > 0) {
    const missingCount = Math.max(1, depth);
    return {
      ok: false,
      error: `Il testo JSON è incompleto: ${
        missingCount === 1
          ? 'manca 1 parentesi graffa chiusa "}"'
          : `mancano ${missingCount} parentesi graffe chiuse "}"`
      }. Copia l'intero oggetto dall'inizio fino alla fine.`,
    };
  }

  if (endIdx < candidate.length - 1) {
    hadNoise = true;
  }

  return {
    ok: true,
    json: candidate.slice(startIdx, endIdx + 1),
    hadNoise,
  };
}

function buildItalianSyntaxErrorMessage(err: unknown, jsonText: string): string {
  const rawMsg = err instanceof Error ? err.message : String(err);

  if (/,\s*[}\]]/.test(jsonText)) {
    return 'Errore di sintassi JSON: è presente una virgola finale di troppo prima di "}" o "]". Rimuovila e riprova.';
  }
  if (/Unexpected end of JSON/i.test(rawMsg)) {
    return 'Il JSON è incompleto o troncato prima della chiusura. Assicurati di aver copiato tutto il blocco.';
  }
  if (/Expected property name|Expected double-quoted/i.test(rawMsg)) {
    return 'Errore di sintassi JSON: le chiavi dei campi devono essere racchiuse tra doppi apici (es. "name": "Test").';
  }
  if (/Unexpected token/i.test(rawMsg)) {
    return `Errore di sintassi JSON: carattere o valore non valido (${rawMsg}). Controlla virgole e virgolette.`;
  }
  return `JSON non valido o malformato (${rawMsg}). Controlla virgole, virgolette e parentesi.`;
}

export function parseJsonObjectFromText(rawInput: string): ParseJsonObjectResult {
  const extracted = extractJsonObjectText(rawInput);
  if (!extracted.ok) {
    return extracted;
  }

  try {
    const value = JSON.parse(extracted.json);
    return { ok: true, value, hadNoise: extracted.hadNoise };
  } catch (err) {
    return {
      ok: false,
      error: buildItalianSyntaxErrorMessage(err, extracted.json),
    };
  }
}
