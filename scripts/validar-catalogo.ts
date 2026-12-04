/**
 * Valida data/musicas.json. Uso: npm run validate:catalogo [-- caminho.json]
 * Sai com código 1 e lista "arquivo:linha [id] motivo" para cada problema.
 */
import { readFileSync } from "node:fs";
import { idMusica } from "../lib/jogo";
import { CATEGORIAS, ehCategoria } from "../lib/tipos";

const ID_VALIDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CAMPOS_TEXTO = ["id", "termoBusca", "respostaTitulo", "respostaArtista", "categoria"] as const;

/** Linha (1-based) onde começa cada item do array de topo. Só roda em JSON já válido. */
function linhasDosItens(texto: string): number[] {
  const linhas: number[] = [];
  let linha = 1;
  let profundidade = 0;
  let emString = false;
  let escape = false;
  let esperandoItem = false;
  for (const c of texto) {
    if (c === "\n") linha++;
    if (emString) {
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') emString = false;
      continue;
    }
    if (profundidade === 1 && esperandoItem && !/[\s,\]]/.test(c)) {
      linhas.push(linha);
      esperandoItem = false;
    }
    if (c === '"') emString = true;
    else if (c === "[" || c === "{") {
      profundidade++;
      if (profundidade === 1) esperandoItem = true;
    } else if (c === "]" || c === "}") profundidade--;
    else if (c === "," && profundidade === 1) esperandoItem = true;
  }
  return linhas;
}

function main(): number {
  const caminho = process.argv[2] ?? "data/musicas.json";
  const texto = readFileSync(caminho, "utf8");

  let dados: unknown;
  try {
    dados = JSON.parse(texto);
  } catch (e) {
    console.error(`${caminho}: JSON inválido: ${(e as Error).message}`);
    return 1;
  }
  if (!Array.isArray(dados)) {
    console.error(`${caminho}:1 o arquivo precisa ser um array de músicas`);
    return 1;
  }

  const linhas = linhasDosItens(texto);
  const problemas: string[] = [];
  const primeiraLinhaDoId = new Map<string, number>();

  dados.forEach((item: unknown, i) => {
    const linha = linhas[i] ?? 0;
    const rotulo = (motivo: string, id?: string) =>
      problemas.push(`${caminho}:${linha} [${id ?? `item ${i + 1}`}] ${motivo}`);

    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      rotulo("item precisa ser um objeto");
      return;
    }
    const m = item as Record<string, unknown>;
    const id = typeof m.id === "string" && m.id ? m.id : undefined;

    for (const campo of CAMPOS_TEXTO) {
      const valor = m[campo];
      if (typeof valor !== "string") rotulo(`campo "${campo}" ausente ou não é texto`, id);
      else if (!valor.trim()) rotulo(`campo "${campo}" está vazio`, id);
    }

    if (!Array.isArray(m.aliases)) {
      rotulo('campo "aliases" precisa ser um array de textos (pode ser [])', id);
    } else {
      m.aliases.forEach((alias, j) => {
        if (typeof alias !== "string" || !alias.trim()) {
          rotulo(`aliases[${j}] precisa ser um texto não vazio`, id);
        }
      });
    }

    if (typeof m.categoria === "string" && m.categoria.trim() && !ehCategoria(m.categoria)) {
      rotulo(`categoria "${m.categoria}" não existe. Use uma de: ${CATEGORIAS.join(", ")}`, id);
    }

    if (id) {
      if (!ID_VALIDO.test(id)) {
        rotulo("id só pode ter letras minúsculas sem acento, números e hífens simples", id);
      }
      if (typeof m.respostaTitulo === "string" && typeof m.respostaArtista === "string") {
        // Versões extras ganham sufixo descritivo: "<titulo-artista>-ao-vivo-1994"
        const esperado = idMusica(m.respostaTitulo, m.respostaArtista);
        if (id !== esperado && !id.startsWith(`${esperado}-`)) {
          rotulo(`id deveria ser "${esperado}" (ou "${esperado}-<sufixo>" para outra versão)`, id);
        }
      }
      const anterior = primeiraLinhaDoId.get(id);
      if (anterior !== undefined) rotulo(`id repetido (já usado na linha ${anterior})`, id);
      else primeiraLinhaDoId.set(id, linha);
    }
  });

  if (problemas.length > 0) {
    console.error(problemas.join("\n"));
    console.error(`\n${problemas.length} problema(s) em ${dados.length} música(s).`);
    return 1;
  }
  console.log(`${caminho}: ${dados.length} música(s) válidas.`);
  return 0;
}

process.exitCode = main();
