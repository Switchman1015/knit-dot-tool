# 編みドットツール

iPadで使える、白黒2値の編み図用ドットエディタです。  
ビルド不要の静的Webアプリなので、ローカル確認はすぐできます。

## できること

- 横300 x 縦300まで設定可能
- セル幅とセル高さを個別に設定
- 下部ツールバーから黒打ち、白戻し、グリッド切替、拡大縮小、設定表示
- 設定シートからサイズ変更、全消去、表示リセット、JPEG / PNG 保存
- 2本指ドラッグで視点移動
- ズームは下部の拡大 / 縮小ボタンで操作
- ローカル保存
- PWAとしてオフライン利用

## GitHubで使う

このフォルダは `GitHub Pages` でそのまま公開できる構成にしてあります。

含まれているもの:

- `.github/workflows/deploy-pages.yml`
- `.nojekyll`

### 公開手順

1. GitHub で空のリポジトリを作成
2. このフォルダをそのリポジトリに push
3. GitHub の `Settings > Pages` を開く
4. `Source` を `GitHub Actions` にする
5. `main` ブランチに push すると自動で公開

公開URLの例:

```text
https://<your-github-id>.github.io/<repository-name>/
```

### ローカルをGit管理にする例

```bash
cd "/Users/sashikana171/Desktop/自主制作/ハンドメイド用ツール"
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/<your-github-id>/<repository-name>.git
git push -u origin main
```

## ローカル起動

このフォルダで以下を実行します。

```bash
python3 -m http.server 4173
```

ブラウザで以下を開きます。

```text
http://127.0.0.1:4173
```

## iPadで使う方法

PWAとして安定して使うなら、`HTTPS` で公開できる静的ホスティングに置くのが簡単です。

候補:

- GitHub Pages
- Netlify
- Cloudflare Pages

iPadでは Safari で開いて、`ホーム画面に追加` すると専用アプリのように使えます。

## 補足

- 初回アクセス後はキャッシュされるため、オフラインでも開ける構成です
- ズーム時のぼけを抑えるため、表示は高解像度描画と `pixelated` 指定を併用しています
- Safari の仕様上、`JPEG保存` は保存先選択ではなく画像表示になる場合があります
