import { buscarFaixa } from "@/lib/itunes";
import { musicaDoDia } from "@/lib/servidor/catalogo";
import { jogoDoToken, type JogoDoToken } from "@/lib/servidor/token";

export const dynamic = "force-dynamic";

/** Headers da Apple que o <audio> precisa para tocar e fazer seek */
const HEADERS_REPASSADOS = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "last-modified",
  "etag",
] as const;

/**
 * GET /api/audio/[token]
 * Proxy do preview da iTunes. O cliente só vê este caminho opaco; a URL da
 * Apple fica no servidor. O header Range é repassado para a CDN da Apple, e a
 * resposta parcial (206) volta com os mesmos headers.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;

  let jogo: JogoDoToken | null;
  try {
    jogo = jogoDoToken(token);
  } catch (erro) {
    console.error("Falha ao validar token de áudio:", erro);
    return new Response(null, { status: 500 });
  }
  if (!jogo) return new Response(null, { status: 404 });
  const musica = musicaDoDia(jogo.data, jogo.categoria);
  if (!musica) return new Response(null, { status: 404 });

  let previewUrl: string;
  try {
    previewUrl = (await buscarFaixa(musica)).previewUrl;
  } catch (erro) {
    console.error("Falha ao buscar preview:", erro);
    return new Response(null, { status: 502 });
  }

  const range = request.headers.get("range");
  let upstream: Response;
  try {
    upstream = await fetch(previewUrl, {
      headers: range ? { Range: range } : {},
      // Binário de ~1 MB: não guardar no Data Cache do Next
      cache: "no-store",
      // Se o navegador cancelar (seek, troca de trecho), cancela na Apple também
      signal: request.signal,
    });
  } catch (erro) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error("Falha ao baixar preview:", erro);
    return new Response(null, { status: 502 });
  }

  // 200 (arquivo inteiro), 206 (trecho) e 416 (Range inválido) seguem para o cliente
  if (![200, 206, 416].includes(upstream.status)) {
    console.error(`Apple respondeu ${upstream.status} ao preview`);
    return new Response(null, { status: 502 });
  }

  const headers = new Headers();
  for (const nome of HEADERS_REPASSADOS) {
    const valor = upstream.headers.get(nome);
    if (valor) headers.set(nome, valor);
  }
  if (!headers.has("accept-ranges")) headers.set("accept-ranges", "bytes");
  // Privado: o token muda por dia e não deve ficar em caches compartilhados
  headers.set("cache-control", "private, max-age=3600");

  return new Response(upstream.body, { status: upstream.status, headers });
}
