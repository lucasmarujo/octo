<p align="center">
  <img src="docs/images/banner.webp" alt="Octo, o Agentic Development Environment" width="720">
</p>

<p align="center">
  <b>Todos os agentes de código com IA, de todos os projetos, numa janela só.</b><br>
  Rode Claude Code, Codex, Cursor e mais oito lado a lado, veja quem precisa de você<br>
  e deixe o Octo orquestrar o resto. No desktop, no celular ou num servidor.
</p>

<p align="center">
  <a href="https://github.com/lucasmarujo/octo/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/lucasmarujo/octo/ci.yml?branch=main&style=flat-square&label=CI"></a>
  <a href="https://github.com/lucasmarujo/octo/releases/latest"><img alt="Versão mais nova" src="https://img.shields.io/github/v/release/lucasmarujo/octo?style=flat-square&label=release&color=0FA892"></a>
  <img alt="Windows, Linux e macOS" src="https://img.shields.io/badge/Windows%20%C2%B7%20Linux%20%C2%B7%20macOS-141718?style=flat-square">
  <img alt="Rust 1.88+" src="https://img.shields.io/badge/Rust-1.88%2B-141718?style=flat-square&logo=rust">
  <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/badge/licen%C3%A7a-MIT-141718?style=flat-square"></a>
</p>

<p align="center">
  <a href="#download">Download</a> ·
  <a href="#o-que-ele-faz">Recursos</a> ·
  <a href="#arquitetura">Arquitetura</a> ·
  <a href="#agentes-suportados">Agentes</a> ·
  <a href="#linha-de-comando-e-servidores">CLI</a> ·
  <a href="docs/reference.pt-BR.md">Referência</a> ·
  <a href="https://octo.marujo.dev">Site</a>
</p>

<p align="center">
  <a href="README.md">English</a> · <b>Português (Brasil)</b>
</p>

<p align="center">
  <img src="docs/images/board.webp" alt="O quadro do Octo: agentes em colunas por estado (precisa de você, trabalhando, terminou, ocioso), com projeto, branch, subagentes e mudanças">
</p>

## Download

Grátis e de código aberto. O Octo usa os planos e as chaves de API que você já tem. Baixe na
[versão mais nova](https://github.com/lucasmarujo/octo/releases/latest):

| Sistema | Download |
| --- | --- |
| Windows 10 e 11 x64 (instalador) | `Octo-setup.exe` |
| Windows 10 e 11 x64 (sem instalar) | `Octo.exe` |
| macOS 11+ (Apple Silicon e Intel) | `Octo-macos.zip` |
| Linux x64 (WebKitGTK 4.1) | `Octo-linux-x86_64` |

O `Octo-setup.exe` instala o Octo para o seu usuário em `%LOCALAPPDATA%\Programs\Octo`, sem pedir administrador,
com atalho no Menu Iniciar; rodar de novo atualiza o Octo no lugar, mesmo com ele aberto, e Configurações ›
Aplicativos desinstala. Nenhum dos dois arquivos é assinado ainda (veja a
[Code signing policy](#code-signing-policy)), então o SmartScreen pode mostrar "O Windows protegeu o
computador": clique em **Mais informações** › **Executar assim mesmo**. No macOS, descompacte o arquivo e
arraste o Octo para Aplicativos: ele é assinado com um Developer ID e notarizado pela Apple, então abre como
qualquer outro app.

Cada release traz um `SHA256SUMS` para conferir o que você baixou (`sha256sum --check SHA256SUMS`, ou `Get-FileHash`
no Windows).

**No celular:** [App Store](https://apps.apple.com/us/app/octo-ai-agents/id6832724791) ·
[Google Play](https://play.google.com/store/apps/details?id=dev.marujo.octo) (em teste), ou o app web que abre pelo QR
code. **Num servidor Linux:** veja [Linha de comando e servidores](#linha-de-comando-e-servidores).

### Primeiros passos

1. Tenha pelo menos um agente instalado e logado (`claude`, `codex`, `cursor-agent`…). O Octo o encontra no `PATH`.
2. Abra o Octo, escolha a pasta do projeto (`ctrl L`) e quem roda a tarefa (`tab`).
3. Escreva a tarefa e aperte `enter`. O agente já começa trabalhando nela.
4. Quando um agente precisa de você, o Octo toca um aviso. `alt N` abre o que espera há mais tempo.

Pode fechar o Octo quando quiser: os agentes continuam rodando, e o Octo se reconecta a eles quando abre de novo.
`F1` mostra todos os atalhos.

## O que ele faz

### Rode vários agentes sem se perder

- **Quadro, lista e grade.** Veja os agentes por estado, por projeto ou todos os terminais de uma vez. Filtre, ordene
  e salve o resultado como uma vista.
- **Estado exato.** Hooks, plugins e o protocolo de cada agente dizem quando ele está trabalhando, esperando ou
  terminou. Ler a tela é só o plano B.
- **Um worktree por agente.** Cada agente tem a própria branch do git. Revise o diff, faça o merge ou abra um pull
  request.
- **Corridas.** `/race` dá a mesma tarefa a 2 a 4 agentes; compare as mudanças e os testes e fique com o melhor.
- **Fila, troca de agente e perfis.** Deixe mensagens na fila de um agente ocupado, continue a tarefa em outro agente
  quando um plano acaba e salve o modelo, o esforço e as instruções que você mais usa.
- **Nada se perde.** Depois de reiniciar a máquina, `ctrl R` retoma as conversas interrompidas. Agentes apagados ficam
  7 dias na lixeira.

### Deixe o Octo orquestrar

O Octo também é um agente que comanda os outros. Peça algo no chat, e ele inicia agentes, acompanha e responde às
perguntas deles. Você escolhe até onde ele vai:

| Modo | O que o Octo faz |
| --- | --- |
| **Observar** | Não responde nada. Toda pergunta chega a você, com o que ele teria respondido |
| **Moderado** | Responde o que as suas regras e a tarefa resolvem. O que está em aberto ou é irreversível espera por você |
| **Bypass** | Decide e permite tudo, sem limites |

Ele pensa com um agente que você já tem, com um segundo de reserva, e as suas regras ficam num arquivo `OCTO.md`.

<p align="center">
  <img src="docs/images/chat.webp" alt="O chat do orquestrador: o Octo respondeu a um agente e deixou uma migração irreversível esperando aprovação">
</p>

### Ponha bots para trabalhar

Um bot é um agente com memória que trabalha sozinho: por horário, à mão, por webhook ou pelo Telegram.

- Comece por um de 15 modelos, ou descreva o bot em uma frase e revise o rascunho.
- Escolha se ele pergunta antes de agir e quanto pode gastar por dia.
- Junte bots num chat e passe o trabalho de um para outro com `@`.
- **Conectores** dão aos bots as ferramentas do GitHub, Linear, Sentry, Notion e outros apps (39 no catálogo), ou de
  qualquer servidor MCP. Os segredos ficam no cofre do sistema, ou num arquivo cifrado onde não há cofre.

<p align="center">
  <img src="docs/images/bots.webp" alt="A página de Bots: cada bot com horário, próxima execução, último resultado e limite de gasto por dia">
</p>

### Saiba quanto custa

O consumo dos planos fica na barra lateral, com a contagem até a renovação. A página **Gastos** calcula os seus tokens a
preço de API, por dia, modelo, projeto, agente e aparelho.

<p align="center">
  <img src="docs/images/spend.webp" alt="A página de Gastos: custo por dia e por modelo, agente, projeto e aparelho">
</p>

### Saia da mesa

Aperte `ctrl P` e escaneie o QR code. O celular acompanha os agentes, responde perguntas, inicia tarefas, revisa as
mudanças e faz o merge, com criptografia de ponta a ponta. O Octo também comanda os seus **outros computadores** por
link e os seus **servidores Linux** por SSH, tudo na mesma janela.

<p align="center">
  <img src="site-next/assets/mobile/overview.webp" alt="O app do celular: todos os agentes, com quem precisa de você no topo" width="240">
  <img src="site-next/assets/mobile/chat.webp" alt="O app do celular: um agente em forma de chat" width="240">
  <img src="site-next/assets/mobile/permission.webp" alt="O app do celular: permitindo uma ação que um agente pediu" width="240">
</p>

**Também vem junto:** uma ilha de estado no topo da tela (Windows e macOS), ditado por voz local, busca em tudo o que os
agentes disseram, temas, e inglês e português.

<sub>As telas do desktop mostram a interface real com dados de exemplo.</sub>

## Arquitetura

Todas as entradas chegam ao mesmo núcleo em Rust. Cada agente roda no próprio processo `holder`, separado da janela,
então fechar, travar ou atualizar o Octo não para ninguém.

```mermaid
flowchart TB
    subgraph clients["Você"]
        direction LR
        desktop["App desktop<br/>Tauri"]
        phone["Celular<br/>iOS · Android · web"]
        cli["octo CLI<br/>--json"]
        outside["Telegram<br/>webhooks"]
    end

    subgraph tunnel["Entrada de fora"]
        direction LR
        net["Túnel Cloudflare<br/>ou Tailscale"]
        relay["octo-relay<br/>endereço fixo"]
    end

    subgraph core["Núcleo do Octo · Rust"]
        direction LR
        hub["Hub<br/>estado e avisos"]
        orchestrator["Orquestrador<br/>observar · moderado · bypass"]
        bots["Bots<br/>horários e memória"]
        connectors["Conectores<br/>apps MCP"]
        data[("Dados locais<br/>sessões · gastos · lixeira")]
    end

    subgraph holders["Um processo holder por agente · sobrevive à janela"]
        direction LR
        h1["holder<br/>Claude Code"]
        h2["holder<br/>Codex"]
        h3["holder<br/>Cursor, OpenCode,<br/>terminal…"]
    end

    remote["Outros computadores<br/>e servidores Linux"]
    repo[("Seus repositórios<br/>um git worktree por agente")]

    desktop --> hub
    cli --> hub
    phone -- "AES-256-GCM" --> net
    phone -. "acha o túnel" .-> relay
    relay -- "aponta para" --> net
    outside -- "Telegram" --> hub
    outside -- "webhooks" --> relay
    net --> hub
    hub <--> orchestrator
    hub <--> bots
    bots --> connectors
    hub --> data
    hub <-- "link cifrado · SSH" --> remote
    hub --> h1 & h3
    hub -- "127.0.0.1 + token" --> h2
    h1 & h2 & h3 --> repo

    classDef client fill:#2563eb,stroke:#93c5fd,color:#ffffff
    classDef way fill:#c2410c,stroke:#fdba74,color:#ffffff
    classDef engine fill:#35fddc,stroke:#0b6b60,color:#04201c
    classDef hold fill:#be185d,stroke:#f9a8d4,color:#ffffff
    classDef store fill:#facc15,stroke:#a16207,color:#1c1917
    class desktop,phone,cli,outside client
    class net,relay,remote way
    class hub,orchestrator,bots,connectors engine
    class h1,h2,h3 hold
    class data,repo store
    style clients fill:#2563eb22,stroke:#2563eb
    style tunnel fill:#c2410c22,stroke:#c2410c
    style core fill:#0fa89222,stroke:#0fa892
    style holders fill:#be185d22,stroke:#be185d
```

| Pasta | O que tem nela |
| --- | --- |
| [`src/`](src) | O núcleo e o CLI: hub, holders, orquestrador, bots, conectores, gastos e o app web |
| [`desktop/`](desktop) | O app desktop: Tauri em Rust, com a interface em JavaScript puro |
| [`mobile/`](mobile) | O app de iOS e Android, em React Native com Expo |
| [`relay/`](relay) | O serviço que dá um endereço fixo a cada computador. Ele repassa chamadas de webhook, nunca o que o celular e o computador conversam |
| [`site-next/`](site-next) | O site, [octo.marujo.dev](https://octo.marujo.dev) |

## Agentes suportados

| `who` | Agente | Programa | Estado exato | Consumo no overview | Retomada após reboot |
| --- | --- | --- | --- | --- | --- |
| `claude` | Claude Code | `claude` | hooks (`--settings`) | 5h e semana | `--resume <id>` |
| `codex` | Codex | `codex` | `notify` | 5h e semana | `codex resume <id>` |
| `kilo` | Kilo CLI | `kilo` | plugin de eventos | saldo (`funds`) e Kilo Pass | `--session <id>` |
| `opencode` | OpenCode | `opencode` | plugin de eventos | OpenCode Go (5h e semana) | `--session <id>` |
| `agy` | Antigravity CLI (sucessor do Gemini CLI) | `agy` | OSC 7501 | 5h e semana | `--conversation=<id>` |
| `grok` | Grok Build | `grok` | título da janela | semana ou mês | `--resume=<id>` |
| `qwen` | Qwen Code | `qwen` | hooks (system defaults) | sem API de consumo | `--resume <id>` |
| `kimi` | Kimi Code | `kimi` | tela | 5h, semana ou mês | `--session <id>` |
| `pi` | Pi | `pi` | OSC 7501 | sem API de uso | `--session-id <id>` |
| `cursor` | Cursor CLI | `cursor-agent` | tela e título da janela | sem API de uso | `--resume <id>` |
| `kiro` | Kiro CLI | `kiro-cli` | tela | sem API de uso | `chat --resume` (última conversa da pasta) |
| `terminal` | PowerShell, bash… | `shell` | atividade da saída | — | reexecuta o comando |

O Octo não muda os arquivos de configuração dos seus agentes. Como cada um é iniciado, lido e retomado está em
[Integração com os agentes](docs/reference.pt-BR.md#integração-com-os-agentes).

## Linha de comando e servidores

O que o app faz, o comando `octo` também faz, com `--json` para scripts. Num servidor Linux, uma linha instala e deixa o
Octo rodando 24 horas por dia:

```sh
curl -fsSL https://octo.marujo.dev/install.sh | sh
```

```sh
octo new -k claude -C ~/dev/api --worktree "corrija o redirect do login"
octo ls --json
octo wait 3                                        # até terminar ou precisar de você
octo race "claude,codex corrija o teste instável"  # mesma tarefa, dois agentes
octo spend --days 7
octo pwa                                           # QR code para o celular
octo --device vps-1 state                          # os mesmos comandos em outro Octo
```

Os downloads de Windows e macOS trazem só o app. Para ter o CLI neles, compile do código-fonte com Rust 1.88+; ele se
instala como `orkai`, o nome antigo do projeto, e aceita os mesmos comandos:

```sh
git clone https://github.com/lucasmarujo/octo.git
cd octo
cargo install --path .
```

Com `octo mcp`, um agente pode iniciar e liderar outros. Veja
[Linha de comando](docs/reference.pt-BR.md#linha-de-comando),
[Rodar o Octo em um servidor](docs/reference.pt-BR.md#rodar-o-octo-em-um-servidor) e
[Agentes que iniciam agentes](docs/reference.pt-BR.md#agentes-que-iniciam-agentes-octo-mcp).

## Segurança

- Os agentes escutam só em `127.0.0.1`, numa porta aleatória, cada um atrás de um token de 256 bits.
- O celular e o computador conversam com AES-256-GCM. A chave vai no QR code e nunca chega ao túnel.
- Os tokens de login são lidos em memória e vão só para o serviço que os emitiu.
- Sem conta e sem telemetria.

Os detalhes estão em [Segurança](docs/reference.pt-BR.md#segurança-1) e
[Como o celular chega no computador](docs/reference.pt-BR.md#como-o-celular-chega-no-computador).

## Code signing policy

O `Octo.exe` e o `Octo-setup.exe` ainda não são assinados. Até lá, o SmartScreen do Windows pode avisar sobre
eles quando baixados pelo navegador: clique em **Mais informações** › **Executar assim mesmo**.

A assinatura vai passar pela [SignPath](https://about.signpath.io) quando a
[SignPath Foundation](https://signpath.org) aceitar o projeto: só as builds deste repositório serão assinadas, e
cada pedido de assinatura será aprovado à mão.

- Committers e revisores: [Lucas Marujo](https://github.com/lucasmarujo)
- Aprovadores: [Lucas Marujo](https://github.com/lucasmarujo)

O `Octo.app`, no `Octo-macos.zip` para Apple Silicon e Intel, é assinado com um certificado
Developer ID Application (time `8VRVBA2X7C`), com o hardened runtime, e notarizado pela Apple, com o ticket
grampeado no app. Só o CI assina, a partir de builds deste repositório; `codesign -dv /Applications/Octo.app`
mostra o time.

**Privacidade.** O Octo não tem telemetria e não envia nada sobre você ou seus projetos; a política
completa está em [octo.marujo.dev/privacy](https://octo.marujo.dev/privacy/). Ele só usa a rede para:

- atualizações: cada vez que abre, lê o `manifest.json` da release da versão mais nova deste repositório no
  GitHub e baixa a versão nova quando existe (`ORKAI_NO_UPDATE=1` desliga, veja
  [Atualização automática](docs/reference.pt-BR.md#atualização-automática)); o Octo da Microsoft Store nunca faz isso, porque a Store
  instala as atualizações dele;
- versões dos agentes: cada vez que a janela abre, o Octo lê o número público da versão de cada agente
  instalado no site de quem o faz (`downloads.claude.ai`, `registry.npmjs.org`, `x.ai`, `code.kimi.com`,
  `pi.dev`, `cursor.com` e o servidor de atualização do Antigravity) para oferecer a atualização;
- consumo dos planos: o token de login de cada agente vai só para o serviço que o emitiu (veja Segurança,
  acima);
- o Octo PWA, só depois que você o liga: o quick tunnel da Cloudflare, com o `cloudflared` baixado da release
  da Cloudflare no GitHub, uma consulta a `cloudflare-dns.com` que espera o endereço do túnel existir antes
  de mostrar o QR code, e o `octo-relay.marujo.dev`, que recebe o endereço do túnel para o endereço fixo
  deste computador apontar para ele; ou o `tailscale serve`;
- o perfil do Windows Terminal, cujo ícone o Windows Terminal carrega de `https://octo.marujo.dev/orkai.ico`.

## Desenvolvimento

```sh
cargo test        # unitários + e2e com PTY real (holder e a própria TUI)
cargo clippy --all-targets -- -D warnings
cargo fmt --check
```

O CI roda os três em Windows, Linux e macOS a cada push no `main` e em cada pull request. Um push no
`main` que sobe a `version` do `Cargo.toml` e passa vira a release
[`v<versão>`](https://github.com/lucasmarujo/octo/releases/latest); os outros pushes não publicam nada.
O instalador do Windows sai de [`installer/octo.iss`](installer/octo.iss) (veja
[`installer/README.md`](installer/README.md)).

## Licença

[MIT](LICENSE).

---

<p align="center">
  <img src="docs/images/banner.webp" alt="Octo" width="240"><br>
  <sub><a href="https://github.com/lucasmarujo/octo/issues">Reportar um problema</a> · <a href="https://github.com/lucasmarujo/octo/releases/latest">Baixar a última versão</a></sub>
</p>

