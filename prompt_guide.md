# Pony V6 XL — 东方人特征提示词模板

## 基础结构

```
score_9, score_8_up, score_7_up, score_6_up,
[人数], [人种], [面部特征], [发型],
[服装状态], [姿态], [视角],
[场景], [光线],
masterpiece, best quality, highly detailed
```

## 东方人特征标签

### 人种/地域
- `asian` — 通用亚洲
- `japanese` — 日本人特征
- `chinese` — 中国人特征
- `korean` — 韩国人特征
- `east asian` — 东亚人（更精确）

### 面部特征
- `slender face` — 瓜子脸
- `soft facial features` — 柔和五官
- `small nose` — 小巧鼻子
- `thin eyebrows` — 细眉
- `double eyelid` — 双眼皮
- `monolid` — 单眼皮

### 肤色
- `pale skin` — 白皙
- `fair skin` —  fair
- `light skin` — 浅色肌肤
- `rosy cheeks` — 腮红/气色好

### 发色/发型
- `black hair` — 黑发（最典型）
- `dark brown hair` — 深棕
- `straight hair` — 直发
- `long hair` — 长发
- `short hair` — 短发
- `bob cut` — 波波头
- `hime cut` — 姬发式
- `ponytail` — 马尾
- `twin tails` — 双马尾
- `messy hair` — 凌乱发型
- `wet hair` — 湿发

### 眼睛
- `brown eyes` — 棕眼
- `black eyes` — 黑眼
- `dark eyes` — 深色眼眸
- `amber eyes` — 琥珀色

## 服装状态（暗示层）

| 类型 | 标签 |
|------|------|
| 日系 | `school uniform`, `sailor uniform`, `serafuku`, `gym uniform`, `buruma` |
| 传统 | `kimono`, `yukata`, `qipao`, `cheongsam`, `hanfu` |
| 现代 | `revealing dress`, `see-through shirt`, `tank top`, `short shorts`, `miniskirt` |
| 状态 | `wet clothes`, `torn clothes`, `off shoulder`, `bare shoulders`, `no shirt` |

## 姿态/视角

| 姿态 | 标签 |
|------|------|
| 坐姿 | `sitting`, `sitting on bed`, `sitting on floor`, `seiza` |
| 卧姿 | `lying`, `on back`, `on stomach` |
| 站姿 | `standing`, `leaning against wall` |
| 动作 | `bending forward`, `stretching`, `arms up`, `hand in hair` |

| 视角 | 标签 |
|------|------|
| 特写 | `close-up`, `portrait`, `upper body` |
| 全身 | `full body` |
| 低角度 | `from below`, `looking up` |
| 高角度 | `from above`, `looking down` |
| 背面 | `from behind`, `back view` |

## 场景/光线

| 场景 | 标签 |
|------|------|
| 室内 | `bedroom`, `bathroom`, `hotel room`, `onsen`, `changing room` |
| 室外 | `beach`, `night street`, `balcony`, `garden` |

| 光线 | 标签 |
|------|------|
| 柔和 | `soft light`, `dim light`, `warm light`, `candlelight` |
| 氛围 | `moonlight`, `neon lights`, `backlight`, `sunset` |
| 效果 | `depth of field`, `bokeh`, `soft focus`, `film grain` |

## 完整示例模板

```
score_9, score_8_up, score_7_up, score_6_up,
1girl, solo, asian, japanese, mature female,
black hair, long hair, straight hair, hime cut,
brown eyes, pale skin, rosy cheeks, slender face,
revealing dress, off shoulder, sitting on bed,
looking at viewer, dim light, soft focus,
bedroom, warm light, masterpiece, best quality, highly detailed
```

```
score_9, score_8_up, score_7_up, score_6_up,
1girl, solo, chinese, mature,
black hair, bob cut, black eyes, fair skin,
see-through shirt, wet clothes, standing,
hand in hair, from side, neon lights,
night street, depth of field, masterpiece, best quality
```

## 反向提示词（保持默认）

```
score_4, score_5, score_6, lowres, bad anatomy, bad hands, text, error, 
missing fingers, extra digit, fewer digits, cropped, worst quality, 
low quality, normal quality, jpeg artifacts, signature, watermark, 
username, blurry, bad feet, mutation, deformed, ugly
```
