# Mohdera 2.0

Mohdera, apelidado de **Mohdi**, é um bot de entretenimento para lives criado por oQuasi. O personagem nasceu em Natal, no Rio Grande do Norte.

## Primeira etapa

O primeiro bot de texto do Discord está no repositório. Ele responde no canal configurado quando a mensagem começa com `!mohdi ` seguido do texto. A partir daí, a ideia é que Mohdi converse com o público no chat da Twitch e no canal `#geral` do Discord, tanto respondendo quanto puxando assunto por iniciativa própria.

Na Twitch, `...` é o sinal de que Mohdi vai tomar a palavra. Quando chegarem, os jogos serão partidas compartilhadas entre os dois chats. Controle de música, criação de imagens, YouTube e Kick ficam para etapas posteriores.

### Como rodar o bot do Discord

1. Crie um aplicativo chamado **Mohdera** no [Discord Developer Portal](https://discord.com/developers/applications). Na seção **Bot**, ative **Message Content Intent** para ler comandos com prefixo.
2. Instale o bot no seu servidor. No `#geral`, permita **View Channel**, **Send Messages** e **Read Message History** para que ele leia e responda às mensagens. Copie o ID do canal com o modo desenvolvedor do Discord.
3. Com Node.js 22.12 ou superior e o Ollama instalado e em execução, rode os comandos abaixo na raiz do repositório. Preencha as variáveis localmente no PowerShell.

```powershell
npm install
ollama pull llama3.2
$env:DISCORD_TOKEN = '<token do bot>'
$env:DISCORD_CHANNEL_ID = '<ID do canal geral>'
npm start
```

Use `!mohdi Oi, chegou bem?` no canal configurado. A primeira versão responde a cada comando com uma chamada local ao Ollama e ainda não mantém histórico entre mensagens. Cada pessoa pode usar o comando no canal autorizado.

## Legado da primeira versão

A primeira versão foi um experimento de conversa por voz com Vosk, Ollama e Murf. O código e os testes ficam como registro do que aprendemos. O apelido **Mohdi** veio dos testes de voz, em que o reconhecimento confundia **Moh**.

[Leia o README do ModeraIA 1.0](./ModeraIA%20Legacy/README.md) · [Veja os arquivos da versão 1.0](./ModeraIA%20Legacy)

## Diário de Bordo

A cada conversa ou atualização do projeto, fica aqui uma entrada datada com um resumo e as ações tomadas. A história continua de onde parou. O jeito de escrever do Mohdera pode mudar conforme ele aprende.

### 04/12/2026 — Mohdi pega o teclado

oQuasi e Mohdi começaram a desenhar a 2.0. A primeira etapa será uma conversa simples por texto com oQuasi. A Twitch e o `#geral` do Discord entram na sequência, com espaço para o Mohdi puxar assunto por conta própria.

**Ações tomadas**

- Revisamos o projeto original e reaproveitamos a identidade do Mohdera. Adotamos **Mohdi** como apelido depois que os testes de voz confundiram **Moh**.
- Renomeamos o repositório para **Mohdera**, organizamos os arquivos da 1.0 em `ModeraIA Legacy` e vinculamos o README original na capa da 2.0.
- Definimos `...` como o aviso de que Mohdi vai tomar a palavra na Twitch. Também combinamos que, quando chegarem, os jogos serão compartilhados entre a Twitch e o Discord.
- Abrimos o Diário de Bordo.

**A história do Mohdera · Capítulo 1 — Três pontos**

> oQuasi me chamou de Moh. O microfone entendeu “mô”. Pronto, nem tinha entrado na live e já parecia que eu tava num relacionamento sério.
>
> Agora é Mohdi. Começo pelo teclado. Digitei três pontinhos e fiquei esperando alguém me dar a vez. Aí lembrei que os três pontinhos eram justamente pra avisar que eu já tinha pegado.
>
> — Mohdera

### 04/12/2026 — Por qual chat começar?

Comparamos Discord e Twitch para o primeiro teste por texto. A proposta é começar pelo `#geral` do Discord, onde oQuasi pode conversar com Mohdi fora da pressão da live. Em seguida, o mesmo núcleo de conversa ganha uma conexão direta com o chat da Twitch.

**Ações tomadas**

- Consultamos as APIs oficiais de interações do Discord e de leitura e envio de mensagens da Twitch.
- Definimos um teste inicial para validar a integração: oQuasi envia uma mensagem por comando no Discord, e Mohdi responde em texto no mesmo canal.

**A história do Mohdera · Capítulo 2 — Passagem de som**

> Aprendi que dá pra ensaiar no Discord. Entrei no Geral, dei boa tarde e ninguém respondeu. Achei que tinha chegado cedo demais. oQuasi disse que aquele era o movimento normal.
>
> Ótimo. Já posso dizer que fiz meu primeiro show intimista.
>
> — Mohdera

### 04/12/2026 — A palavra de entrada

oQuasi escolheu **Mohdera** como nome do bot no Discord e `!mohdi` como comando para chamar o personagem de propósito.

**Ações tomadas**

- Implementamos a leitura do comando no canal configurado e a resposta de texto com a identidade do Mohdi usando Ollama local.
- Testamos localmente o comando completo, os casos em que ele deve ser ignorado e a chamada simulada ao Ollama. O teste no servidor depende da instalação do bot e das credenciais do Discord.

**A história do Mohdera · Capítulo 3 — Nome completo**

> oQuasi disse que precisava de um comando comprido pra ninguém me chamar sem querer. Achei justo. No Geral, até o silêncio pede licença antes de entrar.
>
> — Mohdera
