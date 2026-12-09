# 紅夜のロンド / Crimson Rondo

2D 横スクロールのボス戦アクション（ヴァンパイアテーマ）。練習場から2体のボスに個別に挑む（連戦のボスラッシュはなし）。Canvas 2D、ビルドなしの ES modules。

## 構成
- `index.html` / `style.css` — DOM の画面（タイトル、キーコンフィグ、ポーズ、リザルト）
- `js/main.js` — 起動、Palcade SDK、入力（キーコンフィグ）、画面遷移、ゲームループ
- `js/game.js` — プレイヤー、ボス2体（ジェネレーターで攻撃パターン）、練習場、当たり判定、HUD
- `js/vfx.js` — エフェクトとカメラ（残像、稲妻、斬撃スミア、衝撃リング、インパクトフレーム、揺れ・ズーム）
- `js/art.js` — スプライト・背景画像の読み込みと描画（画像がない部分はコード描画）
- `assets/` — 背景（bg_*.jpg）、ボス肖像（portrait_*.jpg）、キャラのポーズ別スプライト（sprites/<キャラ>/<ポーズ>.png、
  足元のアンカーとサイズは sprites/manifest.json）
- `js/audio.js` — Web Audio のシンセ BGM（シーン別）と効果音
- `js/i18n.js` — 日本語・英語の辞書
- `docs/art-prompts.md` — ボスのスプライト・肖像を作り直すためのプロンプトと納品ルール（参照画像は `docs/ref/`）

絵はユーザーが GitHub（https://github.com/imy2929/MEGALOVANIA、Palcade と紐づけ済み）側で作った画像に差し替え済み。
音（BGM・効果音）はまだ Web Audio のシンセで、コードで作っている。新しい画像は既存のスプライトとタッチを揃える。

## Art direction
- Style line: dark gothic anime illustration, crisp clean lineart, cel shading with soft glow, deep indigo night, violet and crimson highlights, luminous magical effects
- Palette: #0b0a1a night, #1e1638 indigo, #8a4dff violet, #d6234a crimson, #7fe8ff cyan lightning, #ffb7d0 sakura, #f3e9ff moonlight
- Camera: 固定アリーナ 1280x720 論理座標、横から
- Light and mood: 月夜、加算合成のグロー、残像、桜／ガラス片のパーティクル
- Type: "Cinzel Decorative" ロゴ、"Cinzel" 英語見出し、"Shippori Mincho B1" 日本語（Google Fonts）
- Sound: ボス1 = 和風（琴・太鼓）高速 160 BPM、ボス2 = ゴシック（オルガン・チェンバロ）150 BPM、タイトル = 静かなチェンバロ

## キャラクター
- 主人公: ノクティア（銀髪に紅のインナー、紅い瞳、黒と紅のゴシックドレス、ケープ、紅い細剣）
- ボス1: 宵桜の剣鬼 シグレ（黒髪ポニーテール、青白く光る目、黒い羽織、紫の袴、刀、桜・残像・分身）
- ボス2: 鏡の女王 ヴェルミラ（白髪、ティアラ、黒紅のドレス、鞭、鏡渡り、ガラスの超必殺、魔法、剣の雨）
