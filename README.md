# Baixador de Vídeos

App de desktop (Electron) para baixar vídeos e áudios do **YouTube** e de mais de mil outros sites: Instagram, TikTok, X/Twitter, Facebook, Vimeo, Twitch, Reddit e muitos outros. Cole o link e clique em **Baixar**.

<p align="center">
  <a href="https://github.com/JoaoManieri/baixador-de-videos/releases/latest/download/Baixador-de-Videos-win-x64.exe"><img alt="Baixar para Windows" src="https://img.shields.io/badge/Baixar_para-Windows-0078D4?style=for-the-badge&logo=data:image/svg%2bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI%2BPHBhdGggZmlsbD0iI2ZmZiIgZD0iTTMgNS42IDEwLjQgNC42djdIM3pNMTEuNiA0LjQgMjEgM3Y4LjZoLTkuNHpNMyAxMi40aDcuNHY3TDMgMTguNHpNMTEuNiAxMi40SDIxVjIxbC05LjQtMS4zeiIvPjwvc3ZnPg%3D%3D"></a>
  <a href="https://github.com/JoaoManieri/baixador-de-videos/releases/latest/download/Baixador-de-Videos-linux-x86_64.AppImage"><img alt="Baixar para Linux" src="https://img.shields.io/badge/Baixar_para-Linux-E95420?style=for-the-badge&logo=linux&logoColor=white"></a>
  <a href="https://github.com/JoaoManieri/baixador-de-videos/releases/latest/download/Baixador-de-Videos-mac-arm64.dmg"><img alt="Baixar para macOS (Apple Silicon)" src="https://img.shields.io/badge/Baixar_para-macOS-1F1F1F?style=for-the-badge&logo=apple&logoColor=white"></a>
</p>

<p align="center">
  <a href="https://github.com/JoaoManieri/baixador-de-videos/releases/latest"><img alt="Versão mais recente" src="https://img.shields.io/github/v/release/JoaoManieri/baixador-de-videos?label=vers%C3%A3o%20mais%20recente&color=7c5cff"></a>
  &nbsp;·&nbsp; <a href="https://github.com/JoaoManieri/baixador-de-videos/releases">Todas as versões</a>
</p>

<p align="center"><sub>Os botões baixam sempre a versão mais recente. Windows 10 e 11 (64 bits) · Linux 64 bits · macOS com chip Apple (M1 ou mais novo).</sub></p>

Por baixo, o app usa o [yt-dlp](https://github.com/yt-dlp/yt-dlp) para baixar e o [FFmpeg](https://ffmpeg.org) para juntar vídeo e áudio e converter formatos.

## Recursos

- **Vídeo MP4** em qualquer qualidade disponível (até 4K/8K), com preferência por H.264 + AAC, que abre em qualquer player.
- **Áudio MP3 ou M4A**, com capa e informações (título, artista) gravadas no arquivo.
- **Prévia** com miniatura, título, canal, duração e as qualidades realmente disponíveis para aquele vídeo.
- **Playlists**: baixa a playlist inteira numa pasta própria, com os arquivos numerados.
- **Fila de downloads**, com progresso, velocidade e tempo restante; dá para cancelar, tentar de novo e baixar vários ao mesmo tempo.
- **Cookies do navegador** (opcional), para vídeos que exigem login ou têm restrição de idade.
- **Arrastar e soltar** um link na janela, ou `Ctrl+V` em qualquer lugar.
- **Atualização automática do app**: avisa quando sai uma versão nova e instala com um clique.
- **yt-dlp sempre em dia**: o app baixa o yt-dlp oficial na primeira vez (conferindo o checksum) e o atualiza sozinho uma vez por dia, porque os sites mudam com frequência.
- Não depende de nada instalado: o FFmpeg vem junto, e o próprio Electron serve de runtime JavaScript para o yt-dlp resolver os desafios do YouTube.

## Instalação

Use os botões no topo desta página, ou baixe o arquivo do seu sistema na página de **[Releases](https://github.com/JoaoManieri/baixador-de-videos/releases/latest)**:

| Sistema | Arquivo | Observação |
|---|---|---|
| Windows 10/11 (64 bits) | [`Baixador-de-Videos-win-x64.exe`](https://github.com/JoaoManieri/baixador-de-videos/releases/latest/download/Baixador-de-Videos-win-x64.exe) | Instalador. Na primeira vez o Windows pode mostrar "O Windows protegeu o computador": clique em **Mais informações → Executar assim mesmo** (o instalador não é assinado). No Windows 11 ARM também funciona, por emulação. |
| Linux (64 bits) | [`Baixador-de-Videos-linux-x86_64.AppImage`](https://github.com/JoaoManieri/baixador-de-videos/releases/latest/download/Baixador-de-Videos-linux-x86_64.AppImage) | Dê permissão de execução (`chmod +x` ou botão direito → Propriedades → Permitir executar) e abra. Em algumas distribuições é preciso instalar o `libfuse2`. |
| macOS com chip Apple (M1 ou mais novo) | [`Baixador-de-Videos-mac-arm64.dmg`](https://github.com/JoaoManieri/baixador-de-videos/releases/latest/download/Baixador-de-Videos-mac-arm64.dmg) | O app não é assinado pela Apple: na primeira vez, clique com o botão direito no app → **Abrir**. Se o macOS disser que o app "está danificado", rode `xattr -cr "/Applications/Baixador de Vídeos.app"`. Macs com processador Intel não são suportados. |

Na primeira abertura o app baixa o componente yt-dlp (cerca de 40 MB); depois disso, abre na hora.

## Como usar

1. Copie o link do vídeo (da barra de endereço ou do botão "Compartilhar" do site).
2. Clique em **Colar** (ou `Ctrl+V`, ou arraste o link para a janela). A prévia aparece em seguida.
3. Escolha **Vídeo MP4**, **Áudio MP3** ou **Áudio M4A** e, para vídeo, a qualidade.
4. Clique em **Baixar**. Ao terminar, use **Abrir** para tocar o arquivo ou **Pasta** para vê-lo na pasta.

A pasta de destino padrão é a pasta **Downloads**; para trocar, clique no caminho em "Salvar em". Os vídeos são salvos como `Título [1080p].mp4`, para que o mesmo vídeo em outra qualidade não se confunda com o arquivo que já existe.

Em **Configurações** (engrenagem no canto superior direito):

- **Usar cookies do navegador**: para Instagram, vídeos com restrição de idade, conteúdo de membros etc. Escolha um navegador em que você esteja logado no site. Os cookies são lidos no seu próprio computador e só usados pelo yt-dlp para falar com o site.
- **Downloads ao mesmo tempo**: de 1 a 4.
- **Avisar quando um download terminar**: notificação do sistema quando a janela não está em foco.
- **Atualizações do app** e **Atualizar yt-dlp**: verificam na hora, sem esperar a verificação automática.

## Atualização automática

O app instalado consulta as Releases do GitHub ao abrir e a cada 6 horas. Quando encontra uma versão nova:

1. Aparece um aviso no topo da janela: **"Nova versão X disponível"**, com os botões **Ver novidades** e **Atualizar agora**.
2. Em **Atualizar agora**, a atualização é baixada em segundo plano (com barra de progresso), e você continua usando o app.
3. Quando termina: **Reiniciar agora**. Se preferir continuar, ela é instalada sozinha quando você fechar o app.

Funciona no **Windows** (instalador) e no **Linux** (AppImage). No **macOS**, instalar sozinho exige um app assinado pela Apple, então lá o aviso abre a página de download da nova versão.

Em desenvolvimento (`npm start`) e em builds feitos localmente a verificação fica desligada; ela só vale para os executáveis gerados pela CI.

## Publicar uma nova versão (CI do GitHub)

É automático: **cada push na branch `main` vira uma versão nova.** O workflow [`.github/workflows/build.yml`](.github/workflows/build.yml):

1. calcula a próxima versão: a última publicada com o último número +1 (`1.0.1` → `1.0.2`);
2. gera os executáveis de Windows, Linux e macOS no GitHub Actions;
3. publica a Release `vX.Y.Z`, com os executáveis, os arquivos `latest*.yml` (que os apps instalados consultam) e a lista de commits desde a versão anterior como "Novidades".

Em alguns minutos os botões de download deste README passam a entregar a versão nova, e os apps instalados mostram o aviso de atualização.

```bash
git push origin main
```

Para controlar o que acontece:

- **Subir para 1.1.0 ou 2.0.0**: mude o `"version"` do `package.json` para o número desejado e faça o push. Daí em diante a contagem continua a partir dele (`1.1.1`, `1.1.2`…).
- **Fazer push sem publicar**: escreva `[skip ci]` na mensagem do commit. Commits que só mudam arquivos `.md` (como este README) também não geram versão.
- **Testar antes de publicar**: trabalhe numa branch e abra um pull request. A CI compila os três sistemas e deixa os arquivos para baixar na aba **Actions** (seção *Artifacts*), sem publicar nada.
- **Publicar sem novo commit**: aba **Actions → Build e Release → Run workflow** na `main`.

Se o macOS ficar sem máquina disponível no GitHub (acontece às vezes), a Release sai mesmo assim com Windows e Linux. Depois, na execução do workflow, use **Re-run failed jobs** para acrescentar os arquivos do Mac.

O endereço do repositório é embutido no app durante o build da CI (arquivo `app-update.yml`); por isso ele não fica fixo no `package.json`. O repositório precisa ser **público** para os apps instalados conseguirem ler as Releases.

## Desenvolvimento

Requisitos: **Node.js 22.12 ou mais novo**.

```bash
npm install
```

```bash
npm start
```

Para gerar o executável do seu sistema localmente (sai na pasta `dist/`):

```bash
npm run dist
```

Também há `npm run dist:linux`, `npm run dist:win` e `npm run dist:mac`. Cada sistema compila melhor no próprio sistema; para os três de uma vez, use a CI.

Na primeira execução de `npm start`, o Electron baixa o próprio binário (cerca de 100 MB) e o app baixa o yt-dlp.

### Estrutura

```
src/
  main.js          processo principal: janela, IPC, configurações, notificações
  preload.js       ponte segura entre a interface e o processo principal
  ytdlp.js         motor: instala/atualiza o yt-dlp, analisa links, baixa, cancela
  downloads.js     fila de downloads (limite de simultâneos, estados, progresso)
  updater.js       atualização automática do app pelas Releases do GitHub
  settings.js      configurações salvas em JSON
  renderer/        interface (HTML, CSS e JavaScript puro)
assets/icon.png    ícone da janela
build/icon.png     ícone usado nos instaladores
scripts/make-icon.py  gera os ícones (python3 + Pillow)
.github/workflows/build.yml  CI que gera os executáveis e a Release
```

Onde o app guarda os dados (configurações e o yt-dlp):

- Linux: `~/.config/Baixador de Vídeos/`
- Windows: `%APPDATA%\Baixador de Vídeos\`
- macOS: `~/Library/Application Support/Baixador de Vídeos/`

## Solução de problemas

- **"O site recusou o acesso" / erro 403, ou um site que parou de funcionar**: clique em **Atualizar yt-dlp** no rodapé. Quase sempre o site mudou e a versão nova do yt-dlp já resolve.
- **"O site pediu login"**: em Configurações, ative **Usar cookies do navegador** com um navegador em que você esteja logado naquele site. No Chrome/Edge/Brave, se der erro ao ler os cookies, feche o navegador e tente de novo.
- **"A qualidade escolhida não está disponível"**: escolha **Melhor disponível**.
- **"Este site ou link não é suportado"**: o yt-dlp não reconhece esse site. Confira a [lista de sites suportados](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md).
- **AppImage não abre no Linux**: instale o `libfuse2` (no Ubuntu: `sudo apt install libfuse2t64`).

## Uso responsável

Baixe apenas conteúdo que você tem direito de baixar (seus próprios vídeos, conteúdo em domínio público ou com licença que permite) e respeite os termos de uso de cada site e os direitos autorais.

## Créditos e licença

- [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense), baixado do repositório oficial na primeira execução.
- [FFmpeg](https://ffmpeg.org), distribuído pelo pacote [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) sob a GPL; a licença e as informações de origem acompanham o binário dentro do app.
- [Electron](https://www.electronjs.org), [electron-builder](https://www.electron.build) e [electron-updater](https://www.electron.build/auto-update).

Código deste projeto: licença MIT.
