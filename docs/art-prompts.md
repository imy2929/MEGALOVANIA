# シグレ・ヴェルミラ ブラッシュアップ用プロンプト

今の画像は `docs/ref/` にあります。

- `shigure_current.png` — シグレの全ポーズ（air / dash / hurt / idle / stance / swing）
- `vermilla_current.png` — ヴェルミラの全ポーズ（cast / dash / hurt / idle / raise / whipBack）
- `portraits_current.jpg` — 練習場の鏡に映る肖像（左 シグレ、右 ヴェルミラ）

## 作り方のおすすめ順

1. **キャラシート（設定画）を先に1枚作る。** 以降の全ポーズで、これを参照画像として毎回添付します。
   ポーズごとに顔・髪・衣装がブレるのを防ぐためです。
2. **ポーズを1枚ずつ作る。** 下の「共通ブロック」と各ポーズの文を続けて貼り、キャラシートを添付します。
3. 気に入らない部分は、その画像を添付して「手だけ直して」のように部分修正します。

## 納品の約束（ゲームにそのまま入れるため）

- 1枚に1ポーズ、キャラ1人だけ。**右向き**、真横寄りの 3/4 ビュー、全身。
- **足の裏が画像の下端近く**に来るように。頭・武器・翼・羽織の先まで、全部が枠の内側に収まること（今の stance / swing / dash は端が切れています）。
- 背景は **真っ平らな緑 #00FF00**（透過で出せるならそれでも可）。影・地面・文字は描かない。
- ファイル名はポーズ名のまま（例 `shigure/idle.png`）。リポジトリの `assets/sprites/<キャラ>/` に置くか、チャットに添付してください。
  緑の切り抜き、サイズの揃え、足元の位置合わせ（`manifest.json`）はこちらでやります。

---

## 共通ブロック（毎回いちばん上に貼る）

```
2D fighting game character sprite, single full-body character, facing right, side view leaning to 3/4,
entire body including weapon, hair, sleeves and wings fully inside the frame with margin,
feet near the bottom edge. Style: high-quality dark gothic anime illustration like a modern
2D action game boss, crisp clean dark lineart of even weight, cel shading with 2-3 tone steps,
soft colored rim light, glossy hair highlights, detailed fabric folds, large expressive eyes with glow.
Flat solid pure green (#00FF00) background, no ground, no shadow, no text, no frame, no effects
outside the character. Keep the exact same face, hairstyle, costume and colors as the attached reference.
```

---

## シグレ（宵桜の剣鬼）

### キャラシート

```
Character model sheet of the same swordswoman: front view, right-facing side view and back view standing
side by side, full body, plus a close-up of the face and of the katana. Young woman, short layered black hair
with blue-violet sheen, sharp glowing cyan eyes, cool expressionless face. Black haori jacket with wide
sleeves over a dark indigo kimono, deep violet pleated hakama, white tabi and zori sandals, black scabbard
with violet cord at the left hip, slender katana with violet glow along the edge. Red spider lily crest
on the back of the haori. Flat solid pure green background, no text.
```

### ポーズ（共通ブロックのあとに続ける）

| ファイル | 使う場面 | プロンプト |
|---|---|---|
| `idle.png` | 待機 | `Standing ready in a low stance, katana held diagonally in front with both hands, blade pointing forward-up, knees bent, haori sleeves hanging, calm glowing cyan eyes.` |
| `stance.png` | 居合の構え・燕返しの溜め | `Iaido draw stance: deep crouch, body twisted, right hand gripping the hilt of the sheathed katana at the left hip, left hand on the scabbard, eyes locked forward, haori flaring back. Sword is still in the scabbard.` |
| `dash.png` | 高速移動・居合の突進・分身 | `Explosive forward dash, body almost horizontal, leaning far forward, katana held low behind in one hand, haori and hakama streaming backward, hair blown back, one foot pushing off.` |
| `swing.png` | 斬撃の振り抜き・三日月 | `Follow-through of a wide horizontal slash: katana fully extended forward at shoulder height with the right arm, left arm thrown back, hips turned, hakama flared, strong motion in the sleeves. Blade must stay inside the frame.` |
| `air.png` | 空中・千本桜・振りかぶり・桜嵐 | `Mid-air pose, both hands raising the katana overhead ready to strike down, knees tucked, haori and hakama billowing upward, hair floating.` |
| `hurt.png` | 被弾・よろめき | `Staggered backward after taking a hit, torso bent back, one hand thrown out for balance, katana loosely held low, pained grimace, one eye shut, hair and sleeves whipped forward.` |

### 肖像（練習場の鏡、`portrait_shigure.jpg` / 1280×720 の横長）

```
Waist-up portrait of the same swordswoman, slashing with her katana toward the viewer, violet lightning
crackling along the blade, glowing cyan eyes, black haori flaring. Dark night background with cyan
lightning bolts, red spider lilies and floating red petals. Dark gothic anime illustration, cinematic
lighting, 16:9, face in the center third, no text.
```

---

## ヴェルミラ（鏡の女王）

### キャラシート

```
Character model sheet of the same vampire queen: front view, right-facing side view and back view standing
side by side, full body, plus close-ups of the face, the crown and the bone whip. Tall elegant woman,
very long straight silver-white hair, gold and ruby spiked crown, glowing crimson eyes, pale skin.
Black and crimson gothic gown with a gold-trimmed corset, ruby brooch, puffed black sleeves, layered
torn black over-skirt with a crimson under-skirt, black stockings and heeled boots. Large bat wings
with crimson membranes. A long segmented bone whip with a red glowing tip. Flat solid pure green
background, no text.
```

### ポーズ（共通ブロックのあとに続ける）

| ファイル | 使う場面 | プロンプト |
|---|---|---|
| `idle.png` | 待機（浮遊） | `Floating idle pose, upright and regal, one hand resting at the waist, the other raised slightly with fingers curled, wings half spread, gown hanging, cold confident smile.` |
| `whipBack.png` | 鞭の大きな振りかぶり（予備動作） | `Big wind-up for a whip lash: right arm pulled far back behind her head holding the bone whip handle, whip coiling behind her, body twisted away, wings flared, fierce expression. Make the wind-up very readable.` |
| `cast.png` | 魔法・鞭を振り抜いたあと | `Casting forward: right arm fully extended toward the front with an open palm, crimson magic glow in the hand, left arm back, wings spread wide, gown sweeping forward.` |
| `raise.png` | 剣の雨・薔薇の輪舞・超必殺 | `Both arms raised high above her head, palms up, summoning, wings fully spread, hair rising, crown glowing, triumphant expression.` |
| `dash.png` | 鏡渡り・滑空 | `Gliding fast forward, body tilted forward almost horizontal, arms swept back, hair and gown streaming behind, wings angled back like a diving bat. Keep both wing tips inside the frame.` |
| `hurt.png` | 被弾・よろめき・超必殺後のスキ | `Recoiling from a hit, leaning back, one arm shielding the face, wings crumpled, crown tilted, angry pained expression, hair flying forward.` |

### 肖像（練習場の鏡、`portrait_vermilla.jpg` / 1280×720 の横長）

```
Chest-up portrait of the same vampire queen, facing the viewer with a cold stare, glowing crimson eyes,
gold and ruby crown, silver hair framing the face, ruby brooch. Behind her, shattered mirror shards
reflecting her eyes, deep crimson and violet haze. Dark gothic anime illustration, cinematic lighting,
16:9, face in the center third, no text.
```

---

## 任意：追加すると動きが良くなるポーズ

今はほかのポーズで代用している場面です。作ってもらえれば、ゲーム側の割り当てはこちらで変えます。

- シグレ `raise.png` — 三日月を撃つ前の振りかぶり（今は air で代用）
- ヴェルミラ `whipFwd.png` — 鞭を前に振り抜いた瞬間、鞭が手から前方へ伸びる（今は cast で代用。鞭そのものはコードで描くので、手元から少しだけで可）
