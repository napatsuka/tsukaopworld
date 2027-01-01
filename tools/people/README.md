# 人物モデルの作り方

ゲームに入っている `public/people` は、このフォルダのスクリプトで MakeHuman の素材から作ったものです。遊ぶだけ、街を改造するだけなら実行は不要です。

## 素材

どちらも MakeHuman コミュニティが CC0(パブリックドメイン)で公開しているものです。

| 置き場所 | 内容 | 入手先 |
|---|---|---|
| `<素材>/zip` | 服、髪、肌、眉などの標準素材(MakeHuman system assets、約267MB)を展開したもの | https://files.makehumancommunity.org/ |
| `<素材>/base` | 体の形、骨格、顔つきの変形データ | https://github.com/makehumancommunity/makehuman の `makehuman/data` |

## 実行

Node.js 22以上と、Python 3(Pillow、NumPy)が必要です。

```
node tools/people/bake.mjs <素材> main
node tools/people/bake.mjs <素材> crowd
python tools/people/textures.py <素材>
```

- `casts.mjs` 19人分の年齢、体格、顔つき、髪、服の設定。人を変えるときはここを編集
- `crowd.mjs` 街を歩く48人分の設定(海辺、通り、流行の服)と主人公の服。体型、髪型、服の形、柄、色の候補をここで決める
- `garments.mjs` 体の形に沿って服を仕立てる処理。襟、袖、丈、前の開きを関数で指定する
- `stylist.mjs` ボブ、三つ編み、ドレッドなどの髪型を1束ずつ生やす処理
- `bake.mjs` 体と服を組み合わせ、3段階の細かさにして書き出す。`main` は主人公と主要な人物(`people.pak`)、`crowd` は街の48人(`crowd.pak`)。`crowd` の後ろに名前を並べると、その人だけを試せる
- `curtain.mjs` 主人公の髪(センター分けのミディアム)を頭の形に沿って1束ずつ生やす処理
- `simplify.mjs` 遠くの人用に形を簡単にする処理
- `textures.py` 肌、服、髪の画像を縮小・調整する(服のロゴはここで消している)
