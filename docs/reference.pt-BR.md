# Referência do Octo

Os detalhes por trás do [README](../README.pt-BR.md): teclas, worktrees, corridas, skills, CLI, servidores, MCP,
celular e configuração.

> [!NOTE]
> O CLI se chama `octo` quando vem do instalador de servidor e `orkai` quando você compila do código-fonte: é o mesmo
> programa. Sem nenhum comando, ele abre a interface de terminal (TUI) descrita aqui; o app desktop tem os mesmos
> agentes e quase todas as mesmas teclas (`F1` mostra a lista). `orkai` também continua em alguns nomes mantidos por
> compatibilidade, como `.orkai.json` e as variáveis `ORKAI_*`.

## Conteúdo

- [Integração com os agentes](#integração-com-os-agentes)
- [A interface](#a-interface)
- [Teclas](#teclas)
- [Escolhendo a pasta (`/where`)](#escolhendo-a-pasta-where)
- [Uma worktree por agente (`ctrl+t`)](#uma-worktree-por-agente-ctrlt)
- [Corrida de agentes numa tarefa (`/race`)](#corrida-de-agentes-numa-tarefa-race)
- [Configurações do projeto (`.orkai.json`)](#configurações-do-projeto-orkaijson)
- [Modo bypass (`/bypass`)](#modo-bypass-bypass)
- [Anexar arquivos à tarefa](#anexar-arquivos-à-tarefa)
- [Skills dos agentes (`/skill`)](#skills-dos-agentes-skill)
- [Conversar com um agente em chat (UI)](#conversar-com-um-agente-em-chat-ui)
- [Fluxos](#fluxos)
- [Linha de comando](#linha-de-comando)
- [Rodar o Octo em um servidor](#rodar-o-octo-em-um-servidor)
- [Agentes que iniciam agentes (`octo mcp`)](#agentes-que-iniciam-agentes-octo-mcp)
- [O Octo no celular (PWA)](#o-octo-no-celular-pwa)
- [Atualização automática](#atualização-automática)
- [Persistência e recuperação](#persistência-e-recuperação)
- [Configuração](#configuração)
- [Ícone nos terminais](#ícone-nos-terminais)
- [Segurança](#segurança-1)

## Integração com os agentes

- **Lançamento.** A tarefa entra no agente assim que ele fica pronto. No OpenCode e no Kilo ela vai pelo
  `--prompt`, que eles mesmos enviam quando terminam de carregar; nos outros, o Octo digita a tarefa e
  aperta `enter`. O Claude Code, o Grok, o Qwen Code e o Pi nascem com um id de sessão escolhido pelo Octo. Nos
  outros, o Octo descobre a sessão na hora de retomar: pelo `session list` do OpenCode/Kilo, pelo
  `session_index.jsonl` do Kimi Code (`~/.kimi-code`), pelo `last_conversations.json` do Antigravity ou pelas
  conversas que o Cursor guarda para a pasta (`~/.cursor/chats`). Em
  cada caso, é a sessão daquela pasta criada depois do agente e que nenhum outro agente já usa.
- **Estado exato.** Além da leitura da tela, que vale para todos:
  - OpenCode e Kilo carregam um plugin do Octo (`OPENCODE_CONFIG_CONTENT`/`KILO_CONFIG_CONTENT`, só
    naquele processo) que avisa quando a sessão trabalha, pede permissão ou faz uma pergunta, e quando fica
    ociosa;
  - o Qwen Code recebe hooks no formato do Claude Code por um arquivo de system defaults próprio do agente
    (`QWEN_CODE_SYSTEM_DEFAULTS_PATH`), que soma aos seus hooks;
  - o Antigravity é iniciado com `AGY_CLI_OSC7501=on` e o Pi com `PI_PROGRAM_STATUS=1`, e os dois informam
    trabalhando, bloqueado e terminado pelo protocolo OSC 7501;
  - o Grok Build mostra o estado no título da janela (spinner e `⚠ Action Required`), e o Qwen Code também
    (`◐` e `✳`).

  O Octo não mexe em nenhum arquivo de configuração seu. Se você já define uma dessas variáveis, ele não a
  substitui. O Grok Build, o Kimi Code e o Cursor só aceitam hooks na configuração global do usuário, então
  ficam na leitura da tela e do título. O Cursor só mostra o estado no título depois que você liga o
  `/status-indicators` nele; um Cursor sem login conta como esperando você, e a tarefa é digitada depois
  do login.
- **Skills no `/`.** Cada agente sugere as skills e os comandos das pastas que ele mesmo lê, e também as
  dos outros agentes (veja [abaixo](#skills-dos-agentes-skill)).

## A interface

| Área | O que mostra |
| --- | --- |
| Lateral | máquina, sessões com o número de agentes ativos em cada uma, `+ new session` |
| Topo | o homenzinho pixelado, os contadores `agents`, `working`, `paused` e `done` da sessão e, à direita, o consumo dos agentes em que você está logado (veja [abaixo](#consumo-dos-planos)) |
| Lista | agentes agrupados por pasta (com a contagem de cada uma), a pasta e o agente que você usou por último no topo: número, estado, nome, tempo no estado atual, tempo de vida, tipo (`claude`, `codex`, `kilo`, `opencode`, `agy`, `grok`, `qwen`, `kimi`, `pi`, `terminal`) e a frase do que o agente está fazendo; logo abaixo de cada agente, os subagents que ele disparou e ainda estão rodando (`↳`, tipo, há quanto tempo, descrição e a ferramenta em uso) |
| Rodapé | `write a task`, `pc`, `who`, `worktree`, `bypass` e `where` para lançar novos agentes |

### Estados

| Símbolo | Estado |
| :---: | --- |
| `⠋` | trabalhando |
| `‖` | em amarelo, esperando você responder (aprovação, pergunta ou escolha dentro do agente) |
| `✔` | terminou (ainda não visto) |
| `●` | ocioso |
| `$` | terminal |
| `↻` | interrompido (crash/reboot) |
| `✗` | encerrado |

Um terminal em que você roda um agente (`claude`, `codex`, `kilo`, `opencode`, `agy`, `grok`, `qwen`,
`kimi` ou `pi`) vira esse agente sozinho: em até 2 segundos o overview passa a mostrar o tipo, o estado
(trabalhando, esperando você, terminou), os subagents e os contadores como os de um agente lançado pelo
Octo. Ao sair do agente, volta a ser `terminal`. O Qwen Code roda sobre o Node e é reconhecido pelo registro
de sessões dele (`~/.qwen/sessions`), como o Claude Code.

### Estado exato pelos hooks

Ao lançar o Claude Code (2.1.78 ou mais novo), o Octo passa um `--settings` com hooks assíncronos, que não
atrasam o agente. Eles avisam o Octo quando você envia uma tarefa, quando o agente usa uma ferramenta, pede
permissão ou faz uma pergunta, e quando o turno termina. Assim o estado muda na hora, sem depender do texto
da tela; por exemplo, uma resposta final que termina com "Would you like to…?" não vira mais `‖`. No Codex,
o Octo usa o `notify` para saber quando o turno termina. Os outros agentes estão em
[Agentes suportados](../README.pt-BR.md#agentes-suportados).

- Os hooks somam-se aos seus (do usuário, do projeto e dos plugins), sem substituí-los. Se você já passa
  `--settings` em `claude_args`, ou já tem um `notify` no `config.toml` do Codex, o Octo não mexe.
- Cada hook só grava o tipo do evento e a hora num arquivo dentro da pasta do agente; o prompt, os comandos e
  as respostas nunca são gravados em disco.
- A leitura da tela continua como reserva: para agentes iniciados antes desta versão, versões antigas do
  Claude Code, interrupções com `esc`, diálogos sem hook (como o de confiar na pasta) e, no Windows, quando
  não há Git Bash (os hooks do Claude Code rodam nele).

### Avisos

Quando um agente que você não está olhando passa a esperar você (`‖`) ou termina (`✔`):

- toca o sininho do Octo, em dois tons: descendo quando um agente espera você, subindo quando termina, com o
  timbre do sino do vídeo de lançamento, sintetizado pelo próprio Octo (no Windows pelo sistema, no macOS pelo
  `afplay` e no Linux pelo `paplay`, `pw-play` ou `aplay`). Por SSH, ou sem nenhum desses players, o terminal
  toca o sino padrão (no Windows Terminal, a barra de tarefas pisca);
- o terminal recebe uma notificação de área de trabalho (OSC 9, mostrada pelo iTerm2, WezTerm, Ghostty, kitty
  e outros);
- o rodapé avisa `<agente> is waiting for you · alt+n opens it`;
- o título da janela mostra quantos estão esperando e quantos terminaram, em todas as sessões
  (`‖2 ✔1 · Orkai`), visível na barra de tarefas mesmo com o Octo em segundo plano.

`alt+n` (no overview ou dentro de qualquer aba) abre o agente que espera há mais tempo; os que
terminaram vêm depois. Dentro de uma aba, a barra de baixo mostra quantos outros precisam de você.
Abrir o agente marca como visto. Um mesmo agente não toca de novo pelo mesmo motivo em menos de 15 s.

Para receber o aviso em outro lugar (celular, notificação nativa do sistema), configure
`notify_command` (veja [Configuração](#configuração)). O comando roda a cada aviso, sem shell, com
estas variáveis de ambiente: `ORKAI_MESSAGE`, `ORKAI_AGENT_ID`, `ORKAI_AGENT_NAME`, `ORKAI_AGENT_KIND`,
`ORKAI_AGENT_STATE` (`paused` ou `done`), `ORKAI_SESSION`, `ORKAI_AGENT_CWD` e `ORKAI_AGENT_ACTIVITY`
(a frase do que o agente está fazendo). Ele é encerrado se passar de 30 s.

### Consumo dos planos

À direita dos contadores, o overview mostra o consumo **só dos agentes em que você está logado**, use você
o agente agora ou não; quem não tem login não aparece, para a tela não poluir. Para cada um aparecem duas
linhas: a janela de 5 horas (`5h`) e a semanal (`week`), ou a mensal (`month`) quando o plano não tem semana,
ou o saldo (`funds`). Cada janela tem uma barra (verde, amarela a partir de 70%, vermelha a partir de 90%) e a
contagem regressiva até o reset. Até três agentes ficam numa coluna ao lado do homenzinho; com mais, eles
se dividem em colunas, e só numa tela estreita o topo cresce. Os valores são consultados a cada 2 minutos, em
segundo plano, com o login que o próprio agente já guarda na máquina:

- **Claude Code**: `~/.claude/.credentials.json` (ou `CLAUDE_CONFIG_DIR`; no macOS, o Keychain);
- **Codex**: `~/.codex/auth.json` (ou `CODEX_HOME`), com login do ChatGPT;
- **Kilo CLI**: a conta Kilo em `~/.local/share/kilo/auth.json`, com o saldo em dólar e o Kilo Pass do mês;
- **OpenCode**: a chave do OpenCode Go em `~/.local/share/opencode/auth.json` (5h, semana e mês). Só a chave
  do Zen aparece como `api key · no plan limits`; outros provedores do OpenCode não contam;
- **Antigravity**: `agy -p /usage --output-format json`, a consulta que o próprio `agy` faz sem gastar
  quota (o login dele fica no cofre do sistema e o Octo não o lê);
- **Grok Build**: `~/.grok/auth.json` (ou `GROK_HOME`/`GROK_AUTH_PATH`), com o período semanal ou mensal da
  assinatura;
- **Kimi Code**: `~/.kimi-code/credentials` (ou `KIMI_CODE_HOME`), no endpoint do `config.toml` dele.

O Qwen Code não tem API de consumo (o plano gratuito por OAuth acabou em abril de 2026, e o Coding Plan só
mostra o uso no console da Alibaba Cloud), então ele não aparece no topo.

Com o login vencido aparece `login expired` (abrir o agente renova); se a consulta falhar, o último valor
continua na tela com `unavailable`.

## Teclas

**Tarefas e lançamento**

| Tecla | Ação |
| --- | --- |
| digitar + `enter` | inicia um agente com a tarefa digitada |
| `!comando` + `enter` | roda o comando num terminal novo, sem mudar o `who` (ex.: `!npm run dev`) |
| `shift+enter` (ou `alt+enter`) | quebra de linha na tarefa, sem enviar; colar um texto com várias linhas também mantém as quebras |
| `ctrl+↑` (e `ctrl+↓`) | recupera as tarefas que você já mandou nesta sessão; o histórico é esquecido quando o Octo fecha |
| `tab` / `shift+tab` | escolhe quem executa entre os agentes instalados e o terminal; `/who <nome>` escolhe qualquer um |
| `/where <pasta>` ou `ctrl+l` | escolhe a pasta da sessão (veja [abaixo](#escolhendo-a-pasta-where)); clicar no nome de um projeto também |
| `ctrl+t` | liga/desliga a worktree própria para os próximos agentes (veja [abaixo](#uma-worktree-por-agente-ctrlt)) |
| `/bypass` | liga/desliga o modo bypass de permissões para os próximos agentes (veja [abaixo](#modo-bypass-bypass)) |
| `/` | comandos (`tab` completa o nome): `/where`, `/cd`, `/who`, `/session`, `/new-session`, `/rename-session`, `/delete-session`, `/rename`, `/kill`, `/restart`, `/recover`, `/open`, `/worktree`, `/bypass`, `/diff`, `/merge`, `/cross-review`, `/tests`, `/trust`, `/race`, `/compare`, `/pick`, `/help`, `/quit`, além das skills do `who` atual e dos outros agentes (veja [abaixo](#skills-dos-agentes-skill)) |

**Agentes**

| Tecla | Ação |
| --- | --- |
| `↑` `↓` / mouse | seleciona; `enter` ou clique abre o agente numa aba |
| `ctrl+]` | sai da aba do agente e volta para a visão geral |
| `shift+pgup` / roda do mouse | histórico do agente |
| botões laterais do mouse (4 e 5) | volta e avança pela visão geral, pelas páginas e pelos agentes que você abriu; os fechados são pulados |
| arrastar · `ctrl`+clique | num agente que não usa o mouse: seleciona e copia o texto · abre o link web sob o ponteiro |
| `alt+1..9` | pula para uma aba aberta |
| `alt+n` | abre o próximo agente esperando você (ou que terminou), de qualquer tela |
| `ctrl+e` / `f2` | renomeia o agente |
| `delete` | para e remove o agente selecionado (com o texto vazio), após confirmar no popup |
| `ctrl+x` | encerra um agente em execução / remove um encerrado (também pede confirmação no popup) |
| `ctrl+r` | recupera os agentes interrompidos da sessão |
| `ctrl+p` · `/pwa` | liga o Octo PWA e mostra o QR code para parear o celular (`/pwa off` desliga, `/pwa new` troca o código) |

**Sessões e geral**

| Tecla | Ação |
| --- | --- |
| `ctrl+n` · `alt+↑↓` | nova sessão · troca de sessão |
| `f1` (ou `?` com o texto vazio) | mostra/esconde a ajuda |
| `ctrl+c` / `ctrl+q` | sai do Octo; os agentes continuam rodando |

Dentro da aba de um agente todas as teclas vão para ele (Claude Code, OpenCode, PowerShell, bash…),
inclusive `esc`, setas, colagem e mouse quando o programa usa mouse. Quando não usa (um shell, o Codex,
a tela clássica do Claude Code), o Octo faz o que o terminal faria: arrastar seleciona o texto e o copia ao
soltar (`ctrl+c` copia de novo em vez de interromper o agente), e `ctrl`+clique abre um link, inclusive os
mostrados só pelo título.

## Escolhendo a pasta (`/where`)

Digite `/where ` (ou `/cd `) no "write a task". A linha de baixo mostra, ao vivo, as pastas
de onde você está (`where` atual) e vai filtrando conforme você digita. Caminhos relativos partem
do `where` atual; `~` é a sua pasta de usuário.

- `tab` com uma única pasta possível entra nela e já lista as subpastas;
- `tab` com várias completa o prefixo comum e, apertado de novo, percorre as opções
  (`shift+tab` volta);
- `enter` define a pasta. Cada sessão lembra a sua: ao trocar de sessão, o `where` volta para
  a pasta daquela sessão.

`ctrl+l` (ou clicar em `where`) abre o mesmo seletor já preenchido com a pasta atual.

## Uma worktree por agente (`ctrl+t`)

Com `worktree on` no rodapé (`ctrl+t`, `/worktree` ou clique), cada novo agente de IA nasce numa
[worktree do git](https://git-scm.com/docs/git-worktree) própria, numa branch `octo/<nome-do-agente>` criada a
partir do último commit da pasta do `where`. Assim vários agentes mexem no mesmo repositório sem pisar um no
outro, e o seu checkout continua intacto. Terminais (`!comando`) continuam rodando direto na pasta.

- A worktree fica em `octo home`/`worktrees/<número do agente>`, na mesma subpasta do repositório em que você
  estava. Mudanças não commitadas e arquivos fora do git (como `.env`) não vão para ela. O agente pode
  perguntar se você confia na pasta nova.
- Na lista, o agente continua no grupo do projeto e mostra `⎇ 4 files +12 −3`: o que mudou desde que ele
  começou, contando commits, edições e arquivos novos (atualizado a cada 10 s). Dentro da aba, a barra
  mostra a branch.
- Quando dois agentes da sessão mudam o mesmo arquivo de um repositório, cada um mostra `⚠ #<outro agente>`
  ao lado das mudanças e o Octo avisa uma vez (`docker-install and physics-merge both change src/app.rs`),
  antes que o segundo merge vire um conflito. `/diff` lista os arquivos que eles compartilham.
- `/diff` mostra as mudanças do agente selecionado, incluindo arquivos novos (`esc` fecha, setas e
  `pgup`/`pgdn` rolam).
- `/merge` (com o agente parado ou terminado) commita o que estiver pendente na branch dele e faz o merge na
  branch atual do repositório. Se houver conflito, o merge é desfeito, o repositório fica como estava e o
  Octo diz o comando para resolver na mão. Depois do merge, a contagem recomeça do zero.
- `/cross-review` abre outro agente na worktree do agente selecionado para revisar o trabalho dele: ele recebe a
  branch e o commit de comparação, lista bugs, riscos e testes faltando, e é instruído a não mudar nenhum arquivo.
  Por padrão é um agente instalado diferente do que fez o trabalho (o codex revisa o claude, o claude revisa o
  codex); `/cross-review <agente>` escolhe um. Ele aparece no mesmo grupo do projeto, como `review-<nome>`.
- Apagar o agente (`delete` ou `ctrl+x`) apaga também a worktree e a branch `octo/…`; o popup avisa antes.
- Na linha de comando: `octo new --worktree …`; `octo rm` também apaga a worktree.

## Corrida de agentes numa tarefa (`/race`)

`/race claude,codex,opencode corrija o redirect do login` entrega a mesma tarefa a 2 a 4 agentes (um tipo pode
se repetir), cada um na sua worktree e branch do repositório do `where`, para você ficar com o melhor resultado:

- `/compare`, com um deles selecionado, mostra cada agente da corrida com o estado, os testes (veja
  [Configurações do projeto](#configurações-do-projeto-orkaijson)) e os arquivos que ele mudou, com os `+`/`−`;
- `/pick` faz o merge do agente selecionado como o `/merge` e depois apaga os outros agentes da corrida com as
  worktrees e branches deles; o popup diz quantos vão, e se o merge der conflito nada é apagado.

Os agentes recebem o nome do tipo e da tarefa (`claude-corrija-redirect`, `codex-corrija-redirect`…), ficam no
grupo do projeto como qualquer agente em worktree, e o radar de conflito (`⚠`) mostra onde eles mexem nos
mesmos arquivos.

## Configurações do projeto (`.orkai.json`)

Um `.orkai.json` na raiz de um repositório diz duas coisas ao Octo sobre os agentes que trabalham nele em
worktrees:

```json
{
  "copy": [".env", "config/local.toml"],
  "test": "cargo test"
}
```

- **`copy`**: arquivos copiados do seu checkout para cada worktree nova, como um `.env` que o git não leva
  junto. Só são copiados arquivos que o git ignora, então eles nunca aparecem nas mudanças nem num `/merge`;
  caminhos fora do repositório são recusados.
- **`test`**: um comando que o Octo roda na worktree do agente cada vez que ele termina um turno (com `cmd` no
  Windows e `sh` nos outros, por até 30 minutos; um turno novo substitui uma execução ainda em andamento). A
  lista mostra `⠋ test` enquanto roda, depois `✓ test` ou `✗ test`; uma falha aparece no rodapé, `/tests`
  mostra a saída da última execução e o `/merge` avisa quando ela falhou. O comando precisa terminar sozinho,
  sem modo watch.

Como o `test` roda um comando que veio com o repositório, o Octo só o roda depois que você confia naquele
arquivo exato: `/trust` (para o repositório do agente selecionado ou do `where`) mostra o comando e pergunta
antes, e `octo trust` faz o mesmo na linha de comando. Qualquer mudança no `.orkai.json` pede um `/trust` novo;
até lá a lista mostra `? test`. A confiança fica em `trusted.json`, na pasta de dados. Quem roda os testes é o
holder do agente, então eles rodam mesmo com o Octo fechado, e uma vez só com várias janelas do Octo abertas.

## Modo bypass (`/bypass`)

Com `bypass on` no rodapé (`/bypass`, `/bypass on|off` ou clique), cada novo agente de IA já nasce com o modo
de bypass total de permissões do próprio agente: ele roda ferramentas, comandos e edições sem pedir
aprovação. Use só em pastas e máquinas em que você confia nisso. Terminais (`!comando`) não mudam.

| Agente | Flag adicionado |
| --- | --- |
| Claude Code | `--dangerously-skip-permissions` |
| Codex | `--dangerously-bypass-approvals-and-sandbox` (também sem sandbox) |
| Kilo CLI | `--auto`, com `KILO_NO_DAEMON=1` (com um daemon rodando, o Kilo ignora o `--auto`) |
| OpenCode | `--auto` |
| Antigravity | `--dangerously-skip-permissions` |
| Grok Build | `--always-approve` |
| Qwen Code | `--yolo` |
| Kimi Code | `--auto` (o `--yolo` do Kimi ainda pergunta nas ações arriscadas) |
| Pi | `--approve` (o Pi nunca pergunta antes de usar uma ferramenta; isto confia nas configurações e extensões `.pi` da pasta) |
| Cursor | `--force` (o Cursor roda todo comando que não foi mandado negar) |
| Kiro | `--trust-all-tools` (o Kiro roda toda ferramenta sem perguntar; a tela de confiança da pasta continua sendo sua) |

- O modo fica gravado no agente: `ctrl+r`, `/restart` e `octo recover` retomam a conversa ainda em bypass.
- Se os args do agente no `config.json` já escolhem um modo de permissão (como `-a on-request` no Codex ou
  `--approval-mode` no Qwen Code), o Octo não adiciona o flag, porque o agente recusaria os dois juntos.
- Na primeira vez, o Claude Code pede para você aceitar o modo bypass; a tarefa só é digitada depois. As
  telas de "confiar nesta pasta" de cada agente continuam aparecendo.

## Anexar arquivos à tarefa

No Octo, o clipe da caixa de tarefa abre o diálogo de arquivos, e arquivos soltos na janela também são anexados.
Vale qualquer tipo de arquivo, até 20 por tarefa. O Octo não copia nada: o agente recebe a tarefa seguida do
caminho completo de cada arquivo e os lê de onde estão, então um arquivo apagado antes de o agente abrir
também some para ele. Um terminal não recebe arquivos, e os arquivos valem para uma tarefa só.

Um agente que já está rodando recebe arquivos como em qualquer terminal: solte-os sobre o terminal dele e o
Octo digita os caminhos, e cole uma imagem copiada com `ctrl+v` que o Octo a salva e digita o caminho do
arquivo salvo. As imagens coladas ficam na pasta `pasted` dos dados do Octo por uma semana.

## Skills dos agentes (`/skill`)

Com um agente de IA no `who`, o `/` também sugere as skills e os comandos que esse agente tem, lidos do
disco e atualizados sozinhos (instale uma skill e ela aparece em segundos). As pastas de projeto vão da
pasta do `where` até a raiz do repositório:

- **Claude Code**: `~/.claude/skills`, `~/.claude/commands`, `.claude/skills` e `.claude/commands`, e as
  skills dos plugins habilitados (`/plugin:skill`);
- **Codex**: `.agents/skills`, `~/.agents/skills` e `~/.codex/skills` (incluindo as skills de sistema);
- **OpenCode** e **Kilo CLI**: `skill(s)` e `command(s)` de `~/.config/opencode` (ou `~/.config/kilo`),
  `~/.opencode` (`~/.kilo`) e `.opencode` (`.kilo`, `.kilocode`), além de `.claude/skills` e
  `.agents/skills`; comandos em subpastas viram `/pasta/comando`;
- **Antigravity**: `~/.gemini/antigravity-cli/skills` e `.agents/skills` (ou o antigo `.agent/skills`);
- **Grok Build**: `skills` e `commands` de `~/.grok`, `.grok`, `.agents`, `.claude` e `.cursor`;
- **Qwen Code**: `~/.qwen/skills`, `~/.qwen/commands`, `.qwen/skills`, `.qwen/commands` e `.agents/skills`;
- **Kimi Code**: `~/.kimi-code/skills`, `.kimi-code/skills` e `.agents/skills`;
- **Pi**: `~/.pi/agent/skills`, `~/.agents/skills`, `.pi/skills` e `.agents/skills`;
- **Cursor**: `~/.cursor/skills`, `~/.agents/skills`, `.cursor/skills` e `.agents/skills`.

`tab` completa (ou estende o prefixo comum), e `/skill argumentos` + `enter` inicia um agente já
invocando a skill. No Codex o Octo envia no formato dele (`$skill argumentos`) e no Kimi Code e no Pi como
`/skill:skill argumentos`. Os comandos do próprio Octo têm prioridade quando o nome coincide.

### Skills de outros agentes

O `/` também sugere as skills e os comandos de todos os outros agentes, na cor do agente de onde vêm, então
uma skill do Claude Code funciona no Codex, uma do Codex no Antigravity, e assim por diante. O Octo inicia o
agente do `who` pedindo que ele leia o arquivo da skill (o `SKILL.md`, ou o `.md` do comando) e siga as
instruções, com os argumentos que você digitou. Nada é copiado nem instalado, e nenhuma pasta ou configuração
de agente muda. O caminho vai com `/` em qualquer sistema, e os arquivos que a skill cita são lidos a partir
da pasta dela.

Quando o `who` tem uma skill com o mesmo nome, vale a dele; entre os outros agentes, vale o primeiro na ordem
da [tabela](../README.pt-BR.md#agentes-suportados). Uma skill fora do projeto pode fazer o agente pedir permissão antes de ler,
como qualquer outro arquivo seu.

## Conversar com um agente em chat (UI)

Agentes Claude e Codex têm a chave **UI | CLI** no topo da tela deles no app. CLI é o terminal de sempre. UI mostra o
mesmo agente vivo como uma conversa: suas mensagens, as respostas, cada ferramenta usada, os arquivos mudados e uma linha
por subagente. Nada novo é iniciado: o que você digita vai para o mesmo agente, e dá para voltar a qualquer hora.

- Um pedido de permissão vira um cartão com as mesmas opções do terminal. A resposta só vai para o agente se a pergunta
  na tela dele ainda for aquela.
- Um menu que a conversa não guarda (`/model`, `/config`…) mostra um aviso com um botão para a CLI.
- Clique em um subagente para ler a conversa dele, também depois que terminou. É só leitura.
- Mensagens antigas carregam conforme você rola para cima, uma página por vez.
- **Mapa**, no painel lateral, desenha o que o turno está fazendo: subagentes, arquivos, testes, commits e a mescla. Só é
  lido enquanto está aberto.

## Fluxos

Um fluxo é um conjunto de passos que você desenha na aba **Fluxos** do Octo. O próprio Octo roda os passos, na ordem das
linhas: nenhum agente lidera. Os blocos são:

| Bloco | O que faz |
|---|---|
| Agente | inicia um agente do tipo, modelo e permissões que você escolher, com o que fazer |
| Bot | roda um dos seus bots, com a memória e as permissões dele |
| Teste | roda um comando na pasta; passa quando o comando termina sem erro |
| Se / senão | segue uma linha ou a outra: tudo passou, algo falhou, ou gastou mais que um valor |
| Você | para e espera o seu sim, aqui ou no celular |
| Mescla | junta a pasta separada na branch em que a pasta principal está |

- Um agente ou bot pode **decidir se passou**: a resposta dele manda o trabalho para a frente ou para trás. Só Claude e
  Codex julgam.
- Uma linha que volta sempre tem limite, de 1 a 20 vezes. Quando ele acaba, a execução falha e diz isso.
- Todo fluxo tem um **limite de gasto** por execução. O Octo confere enquanto os passos trabalham e para os agentes da
  execução quando ele é atingido, então uma execução pode passar do limite pelo que foi gasto entre duas conferências
  (cerca de 10 segundos). Um bot do Claude também é lido enquanto trabalha, um do Codex
  quando o passo dele termina, e os bots de outros agentes não informam quanto gastam, então não contam. Um
  modelo sem preço conhecido também não conta.
- Uma mescla roda sozinha: ela espera os passos que estão trabalhando na execução, e eles esperam por ela. Uma pergunta
  à espera do seu sim em outra linha não segura a mescla; um passo interrompido segura, até você responder.
- Os agentes de um fluxo em execução não avisam quando cada um termina. Eles ainda avisam quando precisam de você, e o
  fluxo avisa quando espera, falha ou termina.
- Os passos trabalham em uma pasta separada (uma worktree do git), a não ser que você escolha a própria pasta. A mescla
  precisa da separada.
- Tudo fica em disco. Se o Octo fechar no meio de uma execução, os agentes que continuam vivos voltam a ser seguidos. Um
  passo que o Octo não consegue seguir fica **Interrompido** e pede para você rodar de novo ou parar. Nenhum passo roda
  duas vezes sozinho. O mesmo acontece quando você interrompe um agente Claude no meio do passo
  dele, ou quando o Claude ou o Codex termina sem uma resposta.
- Comandos de teste só podem ser escritos no computador que os roda, nunca pelo celular ou por outro Octo.
- Os fluxos ficam em `flows/` dentro da pasta de dados, com as últimas 10 execuções de cada um.

`octo flow show <id> --json` imprime um fluxo; `octo flow add <nome> --file` recebe o mesmo JSON, então dá para copiar um
fluxo ou guardar em um repositório.

## Linha de comando

```text
octo ls [-s sessão] [--json]    lista agentes com o estado ao vivo
octo new -k <agente> -C <pasta> [--worktree] <tarefa...>   (claude, codex, kilo, opencode, agy, grok, qwen, kimi, pi, cursor, kiro, terminal)
octo send <id> <texto...>       digita no agente e aperta enter
octo agent pr-comments <id>     pede ao agente que trate os comentários de review abertos do pull request, teste e dê push
octo agent chat <id> [--before <start>]   lê a conversa de um agente Claude ou Codex; `--before` carrega a página antes de um `start`
octo agent details <id> [--graph]   mostra mudanças, commits, conflitos e subagentes; `--graph` soma os commits de todas as branches, com os pais e os nomes
octo agent subagents <id> [<subagente>]   lista os subagentes, também os que terminaram, ou lê a conversa de um deles
octo agent ask <id>             a pergunta na tela dele (o que ele quer fazer e as opções) e o modo de permissão
octo agent answer <id> <pergunta> --option <tecla>|--text <o que fazer em vez disso>   responde essa pergunta, só se ainda for a mesma
octo agent interrupt <id>       para o turno, o agente continua rodando · octo agent next-mode <id> muda o modo de permissão de um agente Claude
octo agent leave <id...>        deixa agentes interrompidos como estão, para nada mais oferecer recuperá-los
octo wait <id> [--timeout s]    espera o agente terminar o turno, precisar de você ou encerrar
octo attach <id>                usa o terminal atual direto no agente (ctrl+] solta)
octo logs <id> [-n linhas]      transcrição gravada do agente
octo kill <id> · octo rm <id>
octo recover [-s sessão]        relança agentes interrompidos retomando a conversa · octo session recover --agents 3,5 só esses
octo sessions · octo home
octo trust [-C pasta]           deixa os agentes nas worktrees do repositório rodarem o test do .orkai.json
octo update                     baixa e instala a build mais nova
octo flow list|show <id> [--run N]   os fluxos e como foi cada execução, bloco a bloco
octo flow ready                 os fluxos prontos para começar
octo flow add <nome> --ready <id>|--file <json> -C <pasta> [--limit USD] [--test <comando>] [--separate on|off] [--daily HH:MM|--weekdays mon,fri --at HH:MM|--every H]
octo flow edit <id> [flags]     muda só o que for passado · octo flow rm <id> apaga com o histórico
octo flow run <id> [assunto...] [--wait]   roda enquanto o Octo está aberto; `--wait` roda daqui até o fim
octo flow stop <id> · octo flow answer <id> <bloco> --yes|--no [--note <texto>]   para a execução · responde um passo que espera você
octo mcp                        serve o Octo a um agente por MCP (veja abaixo)
octo serve                      roda o servidor até parar, sem desktop (veja Rodar o Octo em um servidor)
octo pwa [--tunnel cloudflare|tailscale]   liga o Octo PWA e imprime o QR code
octo pwa --stop · octo pwa --new-code     desliga · esquece os celulares pareados
```

Com `--json` o comando imprime um documento JSON e sai com 0, ou sai com código diferente de zero com `{"error": "..."}`
(não conseguiu rodar) ou com a lista de respostas que traz um aviso ou erro (rodou e foi recusado).

### Rodando um comando em outro Octo (`--device`)

Todo comando que trabalha com agentes, sessões, rotinas, perfis, views, lixeira, busca ou pastas aceita
`--device <nome ou id>` e roda naquele dispositivo em vez deste computador: o Octo de outro computador adicionado por
link ou um servidor Linux adicionado por ssh (veja `octo device list`). Usa o mesmo link criptografado da tela
Dispositivos e imprime a resposta igual a uma execução local, inclusive `--json` e o código de saída. Um dispositivo
offline falha em 5 segundos; passe `--wait SEGUNDOS` antes do comando para esperar mais.

```text
octo --device build-01 state --json
octo --device build-01 start -k claude -C /srv/app "conserte o teste que falha"
octo --device build-01 send 3 "continue"
octo --device build-01 attach 3
```

As pastas são escritas como no dispositivo (`/caminho`, `~/caminho` ou `C:\caminho`). `settings`, `agents`,
`defender`, `commit`, `device`, e `ls`, `new`, `wait`, `kill`, `rm`, `recover`, `logs`, `home`, `trust`, `update`,
`pwa`, `serve` e `mcp` ainda não rodam em um dispositivo e avisam. Um servidor que pede a senha do ssh precisa antes de
`octo device unlock`.

## Rodar o Octo em um servidor

Uma linha instala a CLI do Octo em um servidor Linux (x86_64 ou aarch64) e mantém o Octo rodando 24/7 nele, para que
rotinas, filas e agentes sigam andando sem nenhum desktop aberto:

```sh
curl -fsSL https://octo.marujo.dev/install.sh | sh
```

O script baixa a última versão, confere o SHA-256 com o `SHA256SUMS` publicado (não instala nada se forem diferentes),
põe o `octo` em `~/.local/bin` (`/usr/local/bin` como root) e, no systemd, cria um serviço que roda `octo serve` e o
reinicia se falhar (um serviço de usuário mantido após o logout com `loginctl enable-linger`, ou um serviço de sistema
como root). Sem systemd, instala o programa e mostra como rodar `octo serve` em segundo plano. `--no-service` instala
só o programa e `OCTO_VERSION=<versão>` fixa uma; o servidor exige o Octo 0.2.63 ou mais novo e o script recusa
versões anteriores. No Mac, use o app Octo.

- **Parear o celular:** no servidor, rode `octo pwa` e leia o QR code.
- **Parear um desktop:** no app Octo (ou em qualquer `octo`), rode `octo device add-server <endereço> --user <usuário>`;
  o Octo chega no servidor por ssh e instala a própria cópia lá. Um servidor que já mostra um link de pareamento também
  entra com `echo '<link>' | octo device add --link-stdin` (o link carrega a chave de pareamento, então não o deixe na
  linha de comando; `octo device add <link>` também funciona).
- **Vários servidores:** adicione cada um e comande qualquer um deles do seu computador com `--device`:

```sh
octo device add-server vps-1.example.com --user deploy
octo device add-server vps-2.example.com --user deploy
octo device list
octo --device vps-1 start -k claude -C /srv/app "conserte o teste que falha"
octo --device vps-2 state --json
```

- **Atualizar:** rode a mesma linha de novo; ela troca o programa e reinicia o serviço.
- **Desinstalar:** `curl -fsSL https://octo.marujo.dev/install.sh | sh -s -- --uninstall` remove o serviço e o programa
  e mantém seus dados em `~/.local/share/Octo` (`$XDG_DATA_HOME/Octo` quando essa variável existe).

## Agentes que iniciam agentes (`octo mcp`)

`octo mcp` serve o Octo a um agente por [MCP](https://modelcontextprotocol.io), para que um agente possa
liderar: entregar partes do trabalho a outros agentes, de qualquer tipo, e acompanhá-los.

| Ferramenta | O que faz |
| --- | --- |
| `start_agent` | inicia outro agente numa tarefa (`claude`, `codex`, `opencode`… ou um `terminal`), na pasta do líder ou em outra, opcionalmente numa worktree própria |
| `wait_for_agent` | espera até esse agente terminar o turno, precisar de uma resposta ou encerrar, e devolve as últimas linhas da tela dele |
| `read_agent` | lê as últimas linhas do terminal dele |
| `send_to_agent` | digita uma mensagem nele e aperta `enter`, opcionalmente esperando o turno que ela inicia |
| `stop_agent` | para o agente |
| `list_agents` | lista os agentes da sessão com estado, pasta, branch e testes |

Adicione uma vez aos agentes que devem poder liderar:

```sh
claude mcp add --scope user orkai -- octo mcp
```

```toml
# ~/.codex/config.toml
[mcp_servers.orkai]
command = "octo"
args = ["mcp"]
```

Os agentes que um líder inicia entram na sessão dele e aparecem logo abaixo dele na visão geral (`↳`), onde você
pode abrir, responder ou parar como qualquer outro. Um líder só manda mensagens ou para os agentes que ele
iniciou; eles só ganham o modo bypass quando o líder tem, e só um líder em modo bypass pode iniciar um
`terminal`, que roda a tarefa sem perguntar; um líder roda no máximo 8 deles ao mesmo tempo; e agentes iniciados
por agentes vão no máximo 3 níveis abaixo. Fora de um agente do Octo, agentes novos entram na sessão `default`
e as ferramentas podem mandar mensagens ou parar qualquer agente.

Para scripts, `octo ls --json` lista os agentes e `octo wait <id>` bloqueia até o agente terminar o turno,
precisar de você ou encerrar (`--timeout` desiste com erro). Um `octo new` rodado dentro de um agente do Octo
registra esse agente como pai do novo.

## O Octo no celular (PWA)

O Octo PWA é o seu Octo no celular, de qualquer lugar: o overview com as sessões, o consumo e os agentes
ao vivo; o terminal de cada agente com as cores; mensagens, teclas (esc, tab, setas, `1`/`2`/`3` para as
permissões, `^c`); agentes novos com quem, onde e worktree; parar, remover, renomear, recuperar
interrompidos, ver o diff e fazer o merge de uma worktree. O desktop e o celular mostram a mesma coisa ao
mesmo tempo.

### Como usar

1. No Octo, aperte `ctrl+p` (ou clique em **▣ Octo pwa** na lateral, ou digite `/pwa`). Ele fica ligado
   até você desligar, inclusive depois de fechar e abrir o Octo.
2. Aponte a câmera do celular para o QR code. O navegador abre o Octo já pareado. Sem a câmera, clique em
   **copy** abaixo do `link` que aparece ao lado do código (ou aperte `c`), mande-o para o celular e abra lá,
   ou cole-o na página que o endereço abre.
3. Opcional: *compartilhar › adicionar à tela de início* deixa o Octo a um toque, como um app.

A lateral mostra `off`, `on` ou quantos celulares estão conectados (`● 2`). Na tela do PWA, `d` desliga e `n`
gera um código novo, o que desconecta e esquece os celulares já pareados. Desligar numa janela
do Octo desliga em todas, e ele fica desligado até você ligar de novo. A ponte registra o que acontece com o
túnel e os celulares em `pwa.log`, na pasta de dados.

Pelo terminal:

```sh
octo pwa                        # liga e imprime o QR code
octo pwa --tunnel tailscale     # usa a sua tailnet em vez da cloudflare
octo pwa --new-code             # esquece os celulares pareados
octo pwa --stop                 # desliga
```

### Como o celular chega no computador

O Octo sobe uma ponte leve num processo à parte, que escuta **só em `127.0.0.1`** e serve o próprio app.
Ela não pesa no Octo: só existe enquanto o PWA está ligado e, sem celular conectado, fica parada. A
ponte só se conecta aos agentes enquanto há um celular aberto, e manda ao celular só o que mudou: o
overview quando um estado muda e, no terminal, só as linhas da tela que mudaram.

Para funcionar fora de casa sem abrir portas no roteador, o Octo usa um túnel que só transporta bytes:

- **cloudflare** (padrão, sem conta): um *quick tunnel* da Cloudflare atrás de um **endereço fixo**. Na
  primeira vez, o Octo baixa o `cloudflared` oficial de `github.com/cloudflare/cloudflared` para a pasta
  `bin/` e confere o SHA-256 publicado antes de usar. Se o `cloudflared` já estiver no `PATH`, usa esse. O
  túnel fica salvo em `pwa-tunnel.json` e é reaproveitado, mas a Cloudflare apaga um quick tunnel que fica
  offline por um tempo (algo entre 5 e 20 minutos), por exemplo com o computador desligado ou dormindo, e aí
  o Octo abre outro. O celular nem percebe: o QR code leva o endereço fixo deste computador,
  `https://<id>.octo.marujo.dev`, que só responde com um redirecionamento para o túnel do momento. Reinicie
  o computador ou desligue e ligue o PWA, e o celular reconecta sozinho, sem escanear de novo. O id são 128
  bits aleatórios criados neste computador e guardados em `pwa-relay.json` junto de um segredo; só esse
  segredo muda para onde o endereço aponta, então ninguém consegue tomá-lo nem receber um igual. O serviço
  por trás dele (`relay/` neste repositório) não carrega tráfego: ele vê o id, o endereço do túnel e o IP de
  quem pergunta, e não guarda registro deles. Um celular pareado antes de existir o endereço fixo é avisado
  dele uma vez, por notificação.
- **tailscale**: o celular fala com o computador **ponto a ponto** pela sua tailnet (`tailscale serve`),
  com endereço fixo. O celular precisa estar na mesma tailnet.

Nenhum servidor seu ou do Octo carrega o que o celular e o computador dizem um ao outro: o endereço fixo só
aponta o celular para o túnel.

### Segurança

- O QR code leva um segredo de 256 bits no **fragmento** da URL (`#k=…`). O navegador nunca envia o
  fragmento pela rede, então o túnel não vê o segredo. O app tira o fragmento da barra de endereço e guarda
  o segredo só naquele celular.
- Cada conexão faz uma troca ECDH P-256 nova e deriva, com HKDF-SHA256 salgado pelo segredo e amarrado às
  duas chaves públicas, uma chave AES-256-GCM para cada sentido. Quem não tem o segredo não deriva as
  chaves, e a ponte fecha a conexão no primeiro frame que não autentica.
- O nonce de cada frame é um contador. Um frame repetido, perdido ou fora de ordem não abre, então o túnel
  não consegue reenviar um comando já digitado.
- A ponte aceita no máximo 8 conexões, dá 10 s para o pareamento e responde com CSP restrita, sem
  `unsafe-inline`.
- Um celular pareado controla os seus agentes (e os terminais) como você no teclado. `n` na tela do PWA ou
  `octo pwa --new-code` esquece todos os celulares de uma vez.

## Atualização automática

Cada push no `main` passa pelos testes nos três sistemas e não publica nada. Quando um push sobe a
`version` do `Cargo.toml`, o CI também gera o Octo para todas as plataformas e publica a release
`v<versão>`, cujos arquivos nunca mudam, com o instalador do Windows, um `manifest.json` contendo a versão, o
commit e o SHA-256 de cada binário do app, e um `SHA256SUMS` com o SHA-256 de todos os arquivos da release
(`sha256sum --check SHA256SUMS`, ou `Get-FileHash` no Windows).

Toda vez que você abre o Octo, ele consulta em segundo plano o manifesto da versão mais nova. Se essa versão for
mais nova que a sua, ele baixa o binário da sua plataforma, confere tamanho e SHA-256, substitui o próprio
executável e oferece reiniciar nele. Os agentes em execução não são afetados, porque rodam de cópias próprias
do binário.

O Octo se atualiza de uma versão para a próxima, não a cada push: cada versão é o mesmo arquivo em todas as
máquinas, então o Windows Defender e o SmartScreen avaliam um binário por versão em vez de um novo, sem
assinatura, a cada poucas horas.

As releases não trazem mais o Octo CLI, então um Octo já instalado fica na versão que tem, e o
`octo update` não tem o que baixar.

- `ORKAI_NO_UPDATE=1` desliga a verificação; `ORKAI_UPDATE_URL` aponta para outro
  servidor de builds.

## Persistência e recuperação

Cada agente roda dentro de um processo `holder` próprio e destacado, dono do pseudo-terminal
(ConPTY no Windows, PTY no Unix). A interface só se conecta a eles.

```mermaid
flowchart LR
    ui["Octo · interface"]
    subgraph holders["um holder por agente, destacado da interface"]
        h1["holder"] -- "ConPTY / PTY" --> a1["claude"]
        h2["holder"] -- "ConPTY / PTY" --> a2["codex"]
        h3["holder"] -- "ConPTY / PTY" --> a3["pwsh / bash"]
    end
    ui -- "127.0.0.1 + token" --> h1
    ui --> h2
    ui --> h3
```

Por isso:

- **Fechar, reiniciar ou atualizar o Octo não derruba nenhum agente.** Ao abrir de novo, ele
  reconecta em todos. O holder roda a partir de uma cópia do binário em `bin/`, então dá para
  recompilar e reinstalar o `orkai` com agentes rodando.
- **Se a interface travar**, os agentes seguem intactos.
- **Se um holder morrer ou a máquina reiniciar**, o agente aparece como `↻ interrupted`.
  `ctrl+r` (ou `octo recover`) relança todos os agentes interrompidos da sessão, cada um na
  sua pasta: o Claude Code volta com `--resume <id da conversa>` (o Octo inicia cada Claude
  com um `--session-id` conhecido), o Codex com `codex resume <id>`, os outros agentes como em
  [Agentes suportados](../README.pt-BR.md#agentes-suportados), e os terminais reexecutam o comando original.
- Toda a saída de cada agente é gravada (com rotação) em `agents/<id>/output.log`. Abrir um
  agente encerrado ou interrompido mostra a última tela, e `octo logs <id>` imprime a transcrição.

Os dados ficam em `octo home`:

| Sistema | Pasta |
| --- | --- |
| Windows | `%LOCALAPPDATA%\Octo` |
| Linux | `~/.local/share/Octo` |
| macOS | `~/Library/Application Support/Octo` |

A variável `ORKAI_HOME` muda esse local.

## Configuração

`config.json` dentro da pasta de dados (criado na primeira execução):

```json
{
  "shell": null,
  "shell_args": [],
  "claude_command": "claude",
  "claude_args": [],
  "codex_command": "codex",
  "codex_args": [],
  "kilo_command": "kilo",
  "kilo_args": [],
  "opencode_command": "opencode",
  "opencode_args": [],
  "agy_command": "agy",
  "agy_args": [],
  "grok_command": "grok",
  "grok_args": [],
  "qwen_command": "qwen",
  "qwen_args": [],
  "kimi_command": "kimi",
  "kimi_args": [],
  "pi_command": "pi",
  "pi_args": [],
  "cursor_command": "cursor-agent",
  "cursor_args": [],
  "kiro_command": "kiro-cli",
  "kiro_args": [],
  "notify": true,
  "notify_sound": true,
  "notify_volume": 100,
  "notify_command": null,
  "notify_args": [],
  "toast_position": "top",
  "pwa_tunnel": "cloudflare",
  "pwa_port": 7470
}
```

`shell` nulo usa `pwsh`/`powershell` no Windows e `$SHELL` no Unix.
Exemplos: `"claude_args": ["--model", "opus"]`, `"opencode_args": ["-m", "opencode/big-pickle"]`. Campos que
faltam no arquivo usam o padrão, então um `config.json` antigo continua valendo.

`pwa_tunnel` escolhe o túnel do Octo PWA (`cloudflare` ou `tailscale`) e `pwa_port` a porta local da
ponte, que só escuta em `127.0.0.1`.

`toast_position` (`top` ou `bottom`) define onde as mensagens curtas aparecem. `top`, o padrão, pode cobrir os
botões no alto da janela; `bottom` deixa eles livres. A mesma escolha fica em Configurações › Aparência.

`notify: false` desliga o sininho, o sino e a notificação do terminal; `notify_sound: false` troca o sininho do
Octo pelo sino padrão do terminal na TUI e não toca som na janela do Octo. `notify_volume` (0 a 100) define a altura do sininho sem mexer no volume do
sistema; o sino do terminal não tem volume próprio. `notify_command` funciona independente deles;
por exemplo, para mandar ao celular pelo [ntfy](https://ntfy.sh):

```json
"notify_command": "sh",
"notify_args": ["-c", "curl -s -d \"$ORKAI_MESSAGE\" ntfy.sh/meu-topico"]
```

Ligue o **Remote Control** no composer do Octo e os agentes Claude Code que ele iniciar abrem com
`--remote-control`, então a sessão pode ser continuada no app do Claude ou em claude.ai/code; um agente
retomado mantém a escolha com que começou. O Codex não tem um equivalente para a sessão interativa no terminal.

## Ícone nos terminais

Nenhum terminal deixa um programa trocar o ícone de uma aba já aberta, então o orkai usa o que cada terminal
oferece. Ao abrir o orkai:

- **Windows Terminal**: o perfil `orkai`, com o ícone do marinheiro, aparece no menu `+` (um
  [fragment](https://learn.microsoft.com/windows/terminal/json-fragment-extensions) em
  `%LOCALAPPDATA%\Microsoft\Windows Terminal\Fragments\orkai`). Abra o orkai por ele, ou deixe-o como perfil
  padrão, e a aba mostra o ícone. O `orkai.exe` também traz o ícone (Explorer, barra de tarefas, Alt+Tab).
- **iTerm2**: um perfil dinâmico `orkai · <seu perfil>` herda tudo do perfil da aba e só troca o ícone; a aba
  usa esse perfil enquanto o orkai está aberto e volta ao seu ao sair. Na primeira vez, o ícone aparece depois
  que o iTerm2 carrega o perfil novo (cerca de um segundo).
- **Linux**: o atalho `orkai` entra no menu de aplicativos (`~/.local/share/applications/orkai.desktop`); os
  terminais do Linux não mostram ícone por aba.

São arquivos novos nas pastas que cada terminal reserva para extensões; o `settings.json` do Windows Terminal
e os seus perfis do iTerm2 não são alterados. Builds locais (`dev`) não criam nada, e
`ORKAI_NO_TERMINAL_PROFILE=1` desliga.

## Segurança

- Os holders escutam somente em `127.0.0.1`, numa porta aleatória, e exigem um token de 256
  bits por agente, que fica apenas na pasta de dados do usuário (permissões `0700`/`0600` no Unix).
- Para mostrar o consumo, o Octo lê o token de login de cada agente só na memória e o envia apenas, por
  HTTPS, ao serviço que o emitiu (`api.anthropic.com`, `chatgpt.com`, `api.kilo.ai`, `opencode.ai`,
  `cli-chat-proxy.grok.com` e o `base_url` HTTPS do Kimi Code); ele nunca é gravado, registrado em log ou
  renovado pelo Octo. O login do Antigravity não é lido: o próprio `agy` faz a consulta.
- Comandos `.cmd`/`.bat` no Windows só recebem argumentos sem os caracteres especiais do cmd; uma tarefa com
  algum deles é digitada no terminal do agente. Shims do npm que apenas repassam para um `.exe` (como o do
  OpenCode) rodam o `.exe` direto, sem cmd.exe.
- Os hooks do Claude Code e do Qwen Code, o `notify` do Codex e o plugin do OpenCode e do Kilo chamam a cópia
  do Octo em `bin/` e só gravam o tipo do evento (trabalhando, esperando você, terminou) na pasta do agente;
  o conteúdo recebido do agente é descartado na memória. Os arquivos de hook e o plugin ficam na pasta do
  agente e só valem para o processo que o Octo lançou; nenhum arquivo de configuração seu é alterado.
- O `test` do `.orkai.json` de um repositório só roda depois que você confia naquele conteúdo exato (`/trust` ou
  `octo trust`); um arquivo editado não roda nada até ser confiado de novo (veja
  [Configurações do projeto](#configurações-do-projeto-orkaijson)).
- O perfil com o ícone (veja [Ícone nos terminais](#ícone-nos-terminais)) só aponta para o executável do Octo e
  para a imagem do ícone, gravada na pasta de dados.
- A ponte do Octo PWA escuta somente em `127.0.0.1` e só aceita o celular que tem o segredo do QR code
  (veja [O Octo no celular](#o-octo-no-celular-pwa)). O túnel nunca recebe o segredo, que viaja no
  fragmento da URL, e só carrega frames AES-256-GCM com nonce por contador.
