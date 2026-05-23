---
name: comfyui-pony-painter
description: 通过局域网 ComfyUI 生成 Pony Diffusion V6 XL 风格的高质量图片。自动添加 Pony 质量标签（score_9 等），所有图片固定为 768×1024、25 steps，避免显存溢出。当用户请求生成 pony 风格图片、插画、角色设计、动漫图像时触发此 skill。
metadata:
  homepage: https://github.com/liaoz/comfyui-pony-painter
---

# ComfyUI Pony Painter

通过局域网 ComfyUI (http://192.168.1.6:8188) 生成 Pony Diffusion V6 XL 风格的图片。

## 触发条件

当用户有以下请求时调用此 skill：
- "生成一张 pony 风格的图片"
- "画一个 anime girl"
- "帮我画一张插画"
- "用 pony 模型生成..."
- 任何涉及图像生成、绘画、插画的请求

## 固定参数说明

为避免显存溢出（OOM），以下参数已由 skill 锁定，**不可更改**：

| 参数 | 固定值 | 说明 |
|------|--------|------|
| 分辨率 | **768×1024** | 固定竖版 |
| 采样步数 | **25** | 平衡质量与速度 |
| CFG Scale | **7.0** | 标准值 |

**用户可调参数：**
- `prompt` (string, 必填): 图像描述，中文或英文
- `seed` (number, 可选): 随机种子，-1 表示随机，默认 -1
- `checkpoint` (string, 可选): 覆盖模型文件名（如果不存在会自动回退）

## 使用说明

**必须**调用 `run_js` 工具，参数如下：

- **script_name**: `index.html`
- **data**: JSON 字符串，包含以下字段：
  - `prompt` (string, 必填): 图像描述
  - `seed` (number, 可选): 随机种子
  - `checkpoint` (string, 可选): 模型文件名

**DO NOT** 使用 `run_intent` 或其他工具。**只能**使用 `run_js`。

### 示例调用

```json
{
  "script_name": "index.html",
  "data": "{\"prompt\":\"a cute anime girl with pink hair, cherry blossoms, highly detailed\"}"
}
```

```json
{
  "script_name": "index.html",
  "data": "{\"prompt\":\"赛博朋克城市夜景，霓虹灯，未来主义\"}"
}
```

## 提示词处理

脚本会自动在用户的 prompt 前添加 Pony 专用质量标签：

```
score_9, score_8_up, score_7_up, score_6_up, score_5_up, score_4_up, <用户提示词>
```

**不要**手动在 prompt 中添加这些标签。

## 输出说明

脚本执行后会返回：
- 生成状态信息（任务 ID、文件名、实际使用的模型等）
- 图片预览（点击预览卡片，长按图片即可保存到相册）
- 如果出错，会返回具体的错误信息

## 故障排查

| 问题 | 原因 | 解决 |
|------|------|------|
| 连接失败 | iPhone 和 ComfyUI 不在同一 WiFi | 确认连接到同一局域网 |
| 模型不存在 | 传入的模型名不在服务器 | 脚本会自动回退到可用模型 |
| 生成超时 | 图片生成超过 5 分钟 | 检查 ComfyUI 服务器负载 |
| 无输出图片 | ComfyUI 工作流节点问题 | 检查 ComfyUI 服务器日志 |
