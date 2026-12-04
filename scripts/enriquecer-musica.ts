/**
 * Busca uma música na iTunes Search API e sugere o item para data/musicas.json.
 * Uso: npm run enrich -- "tempo perdido legiao urbana"
 */
import { readFileSync } from "node:fs";
import { idMusica, normalizar } from "../lib/jogo";
import type { Categoria, MusicaCadastrada } from "../lib/tipos";

interface ResultadoITunes {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  primaryGenreName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
}

/** primaryGenreName da iTunes -> categoria. O que não estiver aqui vira Pop, com aviso. */
const GENERO_PARA_CATEGORIA: Record<string, Categoria> = {
  "Bossa Nova": "MPB",
  "Forró": "MPB",
  Samba: "MPB",
  Pagode: "MPB",
  MPB: "MPB",
  Brazilian: "MPB",
  Sertanejo: "Sertanejo",
  Rock: "Rock Nacional",
  "Hip-Hop/Rap": "Trap",
  "Baile Funk": "Funk",
  Pop: "Pop",
};

// Chaves sem acento e em minúsculas: "Forro" e "forró" também casam com "Forró"
const MAPA_NORMALIZADO = new Map(
  Object.entries(GENERO_PARA_CATEGORIA).map(([genero, categoria]) => [normalizar(genero), categoria]),
);

function sugerirCategoria(genero: string | undefined): { categoria: Categoria; aviso?: string } {
  const categoria = genero ? MAPA_NORMALIZADO.get(normalizar(genero)) : undefined;
  if (categoria === "Trap") {
    return { categoria, aviso: `gênero "${genero}" virou Trap. Revise: pode ser rap, não trap.` };
  }
  if (categoria) return { categoria };
  return {
    categoria: "Pop",
    aviso: `gênero "${genero ?? "desconhecido"}" não tem categoria mapeada e virou Pop. Revise.`,
  };
}

function idsExistentes(): Set<string> {
  try {
    const musicas = JSON.parse(readFileSync("data/musicas.json", "utf8")) as MusicaCadastrada[];
    return new Set(musicas.map((m) => m.id));
  } catch {
    return new Set();
  }
}

async function main(): Promise<number> {
  const termo = process.argv.slice(2).join(" ").trim();
  if (!termo) {
    console.error('Uso: npm run enrich -- "tempo perdido legiao urbana"');
    return 1;
  }

  const params = new URLSearchParams({
    term: termo,
    country: "BR",
    media: "music",
    entity: "song",
    limit: "3",
  });
  const resposta = await fetch(`https://itunes.apple.com/search?${params}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!resposta.ok) {
    console.error(`iTunes respondeu ${resposta.status}`);
    return 1;
  }
  const resultados = ((await resposta.json()) as { results?: ResultadoITunes[] }).results ?? [];
  if (resultados.length === 0) {
    console.error(`Nenhum resultado para "${termo}".`);
    return 1;
  }

  console.log(`Resultados para "${termo}":\n`);
  resultados.forEach((r, i) => {
    console.log(`[${i + 1}] ${r.trackName ?? "?"} – ${r.artistName ?? "?"}`);
    console.log(`    gênero: ${r.primaryGenreName ?? "?"} | trackId: ${r.trackId ?? "?"}`);
    console.log(`    preview: ${r.previewUrl ? "sim" : "NÃO (não pode entrar no catálogo)"}`);
    console.log(`    capa: ${r.artworkUrl100 ?? "nenhuma"}\n`);
  });

  const escolhido = resultados.find((r) => r.previewUrl && r.trackName && r.artistName);
  if (!escolhido?.trackName || !escolhido.artistName) {
    console.error("⚠️  Nenhum resultado tem preview. Esta música não pode entrar no catálogo.");
    return 1;
  }

  const posicao = resultados.indexOf(escolhido) + 1;
  const { categoria, aviso } = sugerirCategoria(escolhido.primaryGenreName);
  const id = idMusica(escolhido.trackName, escolhido.artistName);
  const item: MusicaCadastrada = {
    id,
    termoBusca: termo,
    respostaTitulo: escolhido.trackName,
    respostaArtista: escolhido.artistName,
    categoria,
    aliases: [],
  };

  console.log(`Sugestão a partir do resultado [${posicao}]:`);
  if (posicao !== 1) console.log("⚠️  O resultado [1] não tem preview; a sugestão usa o próximo.");
  if (aviso) console.log(`⚠️  REVISE A CATEGORIA: ${aviso}`);
  if (/[()[\]]| - /.test(escolhido.trackName)) {
    console.log('⚠️  O título tem parênteses ou " - " (ex.: "Ao Vivo", "Remastered"). Limpe respostaTitulo e ajuste o id.');
  }
  if (idsExistentes().has(id)) {
    console.log(`⚠️  O id "${id}" já existe no catálogo. Para outra versão, use um sufixo descritivo (ex.: "${id}-ao-vivo").`);
  }
  console.log("Preencha aliases com nomes alternativos, se houver.\n");
  console.log(JSON.stringify(item, null, 2));
  return 0;
}

main()
  .then((codigo) => {
    process.exitCode = codigo;
  })
  .catch((e: unknown) => {
    console.error("Falha ao consultar a iTunes:", e);
    process.exitCode = 1;
  });
