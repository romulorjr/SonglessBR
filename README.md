# Songless Brasil

Jogo diário de adivinhação de músicas brasileiras, inspirado no [Songless](https://songless.info).

Todo dia (pela data UTC) há uma música secreta, a mesma para todos. Você ouve 0,5s e tenta acertar o título. Cada erro ou pulo libera mais do trecho: 0,5s → 1s → 2s → 5s → 10s. O trecho sempre começa do início da música.

| Tentativa | Trecho | Pontos |
|-----------|--------|--------|
| 1         | 0,5s   | 100    |
| 2         | 1s     | 80     |
| 3         | 2s     | 60     |
| 4         | 5s     | 40     |
| 5         | 10s    | 20     |

## Rodando localmente

```bash
npm install
cp .env.example .env.local
# Gere a chave e cole em AUDIO_SECRET no .env.local:
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
npm run dev
```

Sem `AUDIO_SECRET`, as rotas de áudio e de chute respondem erro 500. Em produção (Vercel), cadastre a mesma variável nas Environment Variables. Trocar a chave muda a música do dia.

Abra http://localhost:3000.

## Estrutura

```
app/
  layout.tsx                 # Layout raiz (pt-BR, fonte Geist)
  page.tsx                   # Página inicial
  globals.css                # Tailwind v4
  api/musica-do-dia/route.ts # Data, número do desafio e caminho opaco do áudio
  api/audio/[token]/route.ts # Proxy do preview da iTunes (com Range)
  api/chutar/route.ts        # Valida o chute, revela a música, rate limit
  api/catalogo/route.ts      # Lista pública para o autocomplete
components/
  Jogo.tsx                   # Estado do jogo, chutes, pulos, localStorage
  BuscaMusica.tsx            # Autocomplete (dropdown acima do input, teclado e mouse)
  Player.tsx                 # Toca o trecho liberado e pausa no limite
  Resumo.tsx                 # Tela final: capa, artista, pontos, links
data/
  musicas.json               # Catálogo de músicas
lib/
  jogo.ts                    # Regras usadas no cliente: etapas, pontuação, datas
  busca.ts                   # Índice Fuse.js do autocomplete
  itunes.ts                  # Cliente da iTunes Search API (só servidor)
  tipos.ts                   # Tipos compartilhados
  servidor/                  # Só servidor: segredo, token, seleção do dia, rate limit
scripts/
  validar-catalogo.ts        # npm run validate:catalogo
  enriquecer-musica.ts       # npm run enrich -- "termo de busca"
```

## Como funciona

- **Música do dia:** `lib/servidor/catalogo.ts` divide os dias (contados desde 01/12/2026 UTC) em ciclos do tamanho do catálogo. Cada ciclo tem uma ordem embaralhada com `HMAC(AUDIO_SECRET)`: toda música aparece uma vez por ciclo, e a ordem não dá para prever sem a chave.
- **Jogo por categoria:** com uma categoria, o sorteio usa só as músicas dela, com um ciclo do tamanho da categoria e uma ordem própria (`HMAC` da categoria, do ciclo e da posição). Sem categoria, é o jogo geral, igual ao de antes. A música do jogo geral nunca é a de uma categoria no mesmo dia: se o sorteio da categoria cair nela, entra a próxima da ordem. Se não sobrar nenhuma (categoria de 1 música que é a do jogo geral), a categoria responde 404 naquele dia.
- **`GET /api/musica-do-dia[?categoria=MPB]`:** devolve só `{ data, numeroDia, audioUrl }`. Nada que identifique a música. A categoria precisa ser exatamente um valor de `CATEGORIAS` (com espaço codificado: `?categoria=Rock%20Nacional`). Categoria desconhecida dá 400, e categoria sem músicas dá 404.
- **`GET /api/audio/<token>`:** proxy do preview de 30s da [iTunes Search API](https://itunes.apple.com/search). O token é `HMAC-SHA256(AUDIO_SECRET, data)` em base64url (22 caracteres), ou `HMAC-SHA256(AUDIO_SECRET, "data:categoria")` no jogo de uma categoria. Até 6h depois da meia-noite UTC, o token de ontem continua valendo. O header `Range` é repassado para a Apple, então o `<audio>` recebe respostas 206.
- **`GET /api/catalogo`:** devolve `[{ id, titulo, artista, categoria, aliases }]` em ordem alfabética, gerado no build. O cliente baixa a lista uma vez e busca localmente com Fuse.js. O índice tem título, artista, aliases e "título artista", todos sem acentos, com `threshold: 0.3` e `ignoreLocation: true`.
- **Autocomplete:** o jogador precisa escolher uma música da lista. As setas ↑↓ e o mouse destacam um item, e Enter ou clique seleciona. Depois disso, o input mostra "Título – Artista". Enter sem nada selecionado mostra "Selecione uma música da lista".
- **`POST /api/chutar`:** recebe `{ palpiteId, data? }` e devolve `{ correto, revelar? }`. O servidor busca o título do `palpiteId` no catálogo e compara com o título da música do dia, sem acentos, caixa ou pontuação. Por isso, qualquer versão com o mesmo título vale, e o reveal mostra sempre a versão que tocou. `{ desistir: true }` devolve só `{ revelar }`. O cliente manda esse pedido depois da última tentativa errada ou quando o jogador clica em "Desistir".
- **`categoria` no chute:** campo opcional com as mesmas regras do query param. Sem ele, o chute vale para o jogo geral.
- **`data` no chute:** campo opcional que escolhe entre os desafios ainda abertos, ou seja, hoje e ontem nas 6h depois da virada. Qualquer outra data recebe erro 400.
- **Rate limit:** 10 pedidos por IP por minuto em `/api/chutar`. Passando disso, a resposta é 429 com `Retry-After`.
- **Pontos:** calculados no cliente a partir da etapa em que o jogador acertou.
- **Progresso:** salvo no `localStorage` com a chave `songless-br:v2:YYYY-MM-DD`.

## Adicionando músicas

1. Rode `npm run enrich -- "tempo perdido legiao urbana"`. O script mostra os 3 primeiros resultados da iTunes e imprime um item pronto para colar. A categoria vem do gênero da iTunes: Bossa Nova, Forró, Samba, Pagode, MPB e Brazilian viram MPB; Sertanejo, Rock (Rock Nacional), Baile Funk (Funk), Hip-Hop/Rap (Trap) e Pop têm categoria própria; o resto vira Pop. Ele avisa quando um resultado não tem preview (essa música não pode entrar), quando a categoria precisa de revisão (Hip-Hop/Rap e gêneros sem mapeamento), quando o título tem "(Ao Vivo)" ou parecido e quando o id já existe.
2. Revise o item, preencha `aliases` e cole em `data/musicas.json`.
3. Rode `npm run validate:catalogo`. Ele sai com código 1 e mostra `arquivo:linha [id] motivo` para cada problema: id repetido, id fora do formato, categoria inexistente, campo vazio ou `aliases` inválido.

Formato de cada item:

```json
{
  "id": "tempo-perdido-legiao-urbana",
  "termoBusca": "Tempo Perdido Legião Urbana",
  "respostaTitulo": "Tempo Perdido",
  "respostaArtista": "Legião Urbana",
  "categoria": "Rock Nacional",
  "aliases": ["tempo perdido", "legiao urbana", "legião"]
}
```

- `id`: título e artista sem acentos, separados por hífen. Depois de publicado, nunca muda. Outra versão da mesma música ganha um sufixo descritivo: `tempo-perdido-legiao-urbana-ao-vivo-1994`.
- `categoria`: `MPB`, `Rock Nacional`, `Sertanejo`, `Funk`, `Trap` ou `Pop`.
- `aliases`: termos extras de busca. Não contam para a vitória.

Atenção: incluir ou reordenar itens muda a música dos dias seguintes.

## Limitações conhecidas (v1)

- Quem abrir `/api/audio/<token>` numa aba ouve os 30s inteiros do preview, sem passar pelos limites dos trechos.
- O link do Spotify é uma busca, não a faixa exata.
- O rate limit fica em memória: vale por instância e zera em cold start. Ele só atrasa quem tenta todas as músicas, não impede.
- O limite de tentativas por dia é controlado pelo cliente. Qualquer um pode chamar `/api/chutar` direto ou pedir `desistir`.
- O IP vem de `x-forwarded-for`, que a Vercel preenche. Fora da Vercel, o cliente consegue forjar esse header.
