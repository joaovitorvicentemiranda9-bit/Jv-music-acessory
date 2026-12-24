# Jv-music-acessory

## JV Music Assistant

Aplicação web pessoal, responsiva, que acessa a Spotify Web API diretamente do navegador. A autenticação usa OAuth 2.0 Authorization Code com PKCE; não há senha do Spotify, client secret ou token de IA no código.

## Executar localmente

Requer Node.js 20 ou superior. Não há dependências npm para instalar.

```sh
npm run dev
```

Abra `http://localhost:5173`. Para uma implantação, sirva os arquivos estáticos em HTTPS e configure como Redirect URI a origem exata exibida na tela de conexão, incluindo a barra final. Por exemplo:

```text
http://localhost:5173/
https://music.example.com/
```

## Configuração do Spotify

1. Crie um aplicativo no [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Em **Settings → Redirect URIs**, adicione exatamente a URI mostrada pelo JV Music Assistant. O Spotify exige correspondência exata entre protocolo, host, porta, caminho e barra final. Para desenvolvimento, use `http://localhost:5173/`; em produção, use a origem HTTPS publicada.
3. Copie o **Client ID** (não o Client Secret) e cole-o na tela de conexão. O Client ID é público; o aplicativo o guarda no `localStorage` do navegador.
4. Conecte sua conta. Na autorização, o Spotify mostra e solicita consentimento para os escopos abaixo.

| Escopo | Uso |
| --- | --- |
| `user-read-private` | Consultar os dados de perfil disponibilizados pela API. |
| `playlist-read-private` | Consultar playlists privadas. |
| `playlist-read-collaborative` | Consultar playlists colaborativas. |
| `user-library-read` | Consultar e remover faixas salvas na biblioteca. |
| `user-top-read` | Consultar artistas mais ouvidos. |
| `user-read-recently-played` | Consultar reproduções recentes disponíveis. |
| `playlist-modify-private` | Criar e editar playlists privadas. |
| `playlist-modify-public` | Criar e editar playlists públicas. |

O aplicativo pede permissão pública e privada para permitir a escolha ao criar uma playlist. Se não precisar criar playlists públicas, remova `playlist-modify-public` de `SCOPES` em `src/spotify.js`. O Spotify pode impor requisitos de modo de desenvolvimento, usuários de teste, elegibilidade e limites de taxa; a aplicação mostra erros da API sem contornar essas regras.

## Funcionalidades e limites da API

- Perfil, playlists, biblioteca, artistas mais ouvidos, reproduções recentes, busca no catálogo, criação/edição de playlists e remoção de faixas salvas.
- É possível criar playlists usando faixas salvas associadas a artistas favoritos ou aos gêneros que o Spotify informou para esses artistas. A API pode não informar gêneros para todos os artistas; “estilo” usa apenas esses gêneros, sem inferir humor ou atributos de áudio.
- O histórico corresponde apenas às reproduções recentes que a API disponibiliza, não ao histórico completo da conta.
- A aplicação não tenta inferir humor, atributos de áudio ou recomendações a partir de endpoints que não usa. A busca, os itens e os metadados dependem do catálogo, permissões e disponibilidade do Spotify.
- Tokens de acesso e atualização ficam em `sessionStorage` e são removidos ao desconectar; não são enviados a um servidor desta aplicação. A proteção do navegador contra XSS e a segurança de HTTPS continuam importantes.

## Integração futura com IA

`src/spotify.js` isola chamadas ao Spotify e ao serviço de recomendações. Para ativar a ponte, configure uma URL HTTPS em `assistantApiUrl` no `config.js`. A tela de IA requer consentimento explícito antes de enviar contexto musical.

O serviço configurado recebe um `POST` JSON:

```json
{
  "task": "music-recommendations",
  "context": {
    "topArtists": [{ "name": "Artista", "genres": ["gênero"] }],
    "recentTracks": [{ "name": "Faixa", "artists": "Artista" }]
  }
}
```

Responda com JSON no formato:

```json
{
  "recommendations": [
    { "title": "Ideia", "reason": "Por que pode combinar", "query": "termo para pesquisar no Spotify" }
  ]
}
```

O endpoint de IA é uma integração externa opcional e não está incluído nesta aplicação. O cliente aceita endpoints HTTPS ou da mesma origem. Em produção, implemente-o em um backend próprio, valide origem e payload, aplique limites e controles de privacidade, e mantenha credenciais do provedor de IA apenas no servidor. As consultas e alterações musicais continuam passando pela Spotify Web API oficial. Para revogar o acesso concedido, remova o aplicativo autorizado nas configurações da sua conta Spotify; desconectar aqui remove os tokens desta sessão.
