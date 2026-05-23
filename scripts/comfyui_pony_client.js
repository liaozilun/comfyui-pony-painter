#!/usr/bin/env node
/**
 * ComfyUI Pony 风格图片生成客户端 (Node.js)
 * 调用局域网 ComfyUI 生成 Pony Diffusion V6 XL 风格图片
 *
 * 用法:
 *   node comfyui_pony_client.js --prompt "a cute anime girl, cherry blossoms"
 *   node comfyui_pony_client.js --prompt "赛博朋克城市" --width 1216 --height 832
 *   node comfyui_pony_client.js -p "furry character, forest" --seed 42 -o ./output.png
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');

const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);
const mkdir = promisify(fs.mkdir);

// ==================== 默认配置 ====================
const DEFAULT_SERVER = '192.168.1.6:8188';
const DEFAULT_WORKFLOW = 'workflow_pony.json';
const DEFAULT_OUTPUT = 'output.png';
const DEFAULT_WIDTH = 1024;
const DEFAULT_HEIGHT = 1024;
const DEFAULT_STEPS = 30;
const DEFAULT_CFG = 7.0;
const DEFAULT_SEED = -1;

const PONY_POSITIVE_PREFIX = 'score_9, score_8_up, score_7_up, score_6_up, score_5_up, score_4_up, ';
const PONY_NEGATIVE_PREFIX = 'score_4, score_5, score_6, ';
const DEFAULT_NEGATIVE = 'lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry, bad feet, mutation, deformed, ugly';

// ==================== HTTP 工具 ====================
function httpPost(hostname, port, path, data) {
  return new Promise((resolve, reject) => {
    const jsonData = JSON.stringify(data);
    const options = {
      hostname,
      port,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(jsonData),
      },
    };

    const req = http.request(options, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          resolve(body);
        }
      });
    });

    req.on('error', reject);
    req.write(jsonData);
    req.end();
  });
}

function httpGet(hostname, port, path, query = null) {
  return new Promise((resolve, reject) => {
    let fullPath = path;
    if (query) {
      const qs = new URLSearchParams(query).toString();
      fullPath += '?' + qs;
    }

    const options = {
      hostname,
      port,
      path: fullPath,
      method: 'GET',
    };

    const req = http.request(options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => { chunks.push(chunk); });
      res.on('end', () => {
        resolve(Buffer.concat(chunks));
      });
    });

    req.on('error', reject);
    req.end();
  });
}

// ==================== 核心功能 ====================
async function queuePrompt(workflow, serverAddress) {
  const [hostname, portStr] = serverAddress.split(':');
  const port = parseInt(portStr, 10) || 8188;
  const payload = {
    prompt: workflow,
    client_id: generateUUID(),
  };

  try {
    const result = await httpPost(hostname, port, '/prompt', payload);
    if (!result.prompt_id) {
      throw new Error('No prompt_id in response: ' + JSON.stringify(result));
    }
    return result.prompt_id;
  } catch (err) {
    if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
      console.error(`❌ 无法连接到 ComfyUI (${serverAddress})`);
      console.error('   请确认 ComfyUI 已启动并监听 ' + serverAddress);
      process.exit(1);
    }
    throw err;
  }
}

async function getHistory(promptId, serverAddress) {
  const [hostname, portStr] = serverAddress.split(':');
  const port = parseInt(portStr, 10) || 8188;
  const data = await httpGet(hostname, port, `/history/${promptId}`);
  return JSON.parse(data.toString());
}

async function getImage(filename, subfolder, folderType, serverAddress) {
  const [hostname, portStr] = serverAddress.split(':');
  const port = parseInt(portStr, 10) || 8188;
  return httpGet(hostname, port, '/view', {
    filename,
    subfolder,
    type: folderType,
  });
}

async function waitForCompletion(promptId, serverAddress, timeoutSeconds = 300) {
  const startTime = Date.now();
  console.log('⏳ 等待生成完成...');

  while (true) {
    if (Date.now() - startTime > timeoutSeconds * 1000) {
      console.error('❌ 生成超时！');
      process.exit(1);
    }

    const history = await getHistory(promptId, serverAddress);

    if (history[promptId]) {
      const item = history[promptId];
      const status = item.status || {};

      if (status.completed) {
        console.log('✅ 生成完成！');
        return item;
      } else if (status.status_str === 'error') {
        console.error('❌ 生成出错:', JSON.stringify(status, null, 2));
        process.exit(1);
      }
    }

    await sleep(1000);
  }
}

function extractOutputFiles(historyItem) {
  const outputs = historyItem.outputs || {};
  const files = [];

  for (const nodeId of Object.keys(outputs)) {
    const nodeOutput = outputs[nodeId];
    if (nodeOutput.images) {
      for (const imgInfo of nodeOutput.images) {
        files.push({
          filename: imgInfo.filename,
          subfolder: imgInfo.subfolder || '',
          type: imgInfo.type || 'output',
        });
      }
    }
  }

  return files;
}

function updateWorkflow(workflow, positivePrompt, negativePrompt, width, height, steps, cfg, seed, checkpointName) {
  const wf = JSON.parse(JSON.stringify(workflow)); // 深拷贝

  for (const nodeId of Object.keys(wf)) {
    const node = wf[nodeId];
    if (typeof node !== 'object' || node === null) continue;

    const classType = node.class_type || '';
    const inputs = node.inputs || {};
    const meta = node._meta || {};

    // 更新正向提示词
    if (classType === 'CLIPTextEncode') {
      const title = meta.title || '';
      if (title.includes('Positive') || title.includes('positive')) {
        inputs.text = positivePrompt;
      } else if (title.includes('Negative') || title.includes('negative')) {
        inputs.text = negativePrompt;
      }
    }

    // 更新图像尺寸
    if (classType === 'EmptyLatentImage') {
      inputs.width = width;
      inputs.height = height;
    }

    // 更新采样参数
    if (classType === 'KSampler') {
      inputs.steps = steps;
      inputs.cfg = cfg;
      inputs.seed = seed >= 0 ? seed : (Date.now() % 4294967296);
    }

    // 更新模型
    if (classType === 'CheckpointLoaderSimple' && checkpointName) {
      inputs.ckpt_name = checkpointName;
    }
  }

  return wf;
}

// ==================== 主函数 ====================
async function generateImage(options) {
  const {
    prompt,
    negative,
    width,
    height,
    steps,
    cfg,
    seed,
    output,
    workflow,
    server,
    checkpoint,
    noPonyPrefix,
  } = options;

  console.log('🎨 ComfyUI Pony 图像生成');
  console.log(`   提示词: ${prompt}`);
  console.log(`   尺寸: ${width}x${height}`);
  console.log(`   步数: ${steps} | CFG: ${cfg} | 种子: ${seed >= 0 ? seed : '随机'}`);
  console.log(`   ComfyUI: http://${server}`);
  console.log('');

  // 加载工作流
  const scriptDir = __dirname;
  let workflowPath = path.join(scriptDir, workflow);

  if (!fs.existsSync(workflowPath)) {
    workflowPath = path.resolve(workflow);
    if (!fs.existsSync(workflowPath)) {
      console.error(`❌ 找不到工作流文件: ${workflow}`);
      console.error('   请将 workflow_pony.json 放在脚本同级目录');
      process.exit(1);
    }
  }

  const wfRaw = await readFile(workflowPath, 'utf8');
  const wf = JSON.parse(wfRaw);

  // 处理提示词：自动添加 Pony 质量标签
  let positivePrompt = noPonyPrefix ? prompt : (PONY_POSITIVE_PREFIX + prompt);
  let negativePrompt = negative || DEFAULT_NEGATIVE;
  if (!noPonyPrefix && !negativePrompt.startsWith('score_4')) {
    negativePrompt = PONY_NEGATIVE_PREFIX + negativePrompt;
  }

  // 更新工作流
  const updatedWf = updateWorkflow(wf, positivePrompt, negativePrompt, width, height, steps, cfg, seed, checkpoint);

  // 提交任务
  const promptId = await queuePrompt(updatedWf, server);
  console.log(`📋 任务 ID: ${promptId}`);

  // 等待完成
  const historyItem = await waitForCompletion(promptId, server);

  // 提取输出文件
  const files = extractOutputFiles(historyItem);

  if (files.length === 0) {
    console.error('❌ 未找到生成的图片');
    process.exit(1);
  }

  // 下载图片
  const outputDir = path.dirname(path.resolve(output));
  await mkdir(outputDir, { recursive: true });

  for (let i = 0; i < files.length; i++) {
    const fileInfo = files[i];
    const imgData = await getImage(fileInfo.filename, fileInfo.subfolder, fileInfo.type, server);

    let outPath;
    if (files.length === 1) {
      outPath = path.resolve(output);
    } else {
      const ext = path.extname(output);
      const stem = path.basename(output, ext);
      outPath = path.join(outputDir, `${stem}_${i}${ext}`);
    }

    await writeFile(outPath, imgData);
    console.log(`✅ 图片已保存: ${outPath}`);
  }

  return path.resolve(output);
}

// ==================== 工具函数 ====================
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    prompt: '',
    negative: '',
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    steps: DEFAULT_STEPS,
    cfg: DEFAULT_CFG,
    seed: DEFAULT_SEED,
    output: DEFAULT_OUTPUT,
    workflow: DEFAULT_WORKFLOW,
    server: DEFAULT_SERVER,
    checkpoint: '',
    noPonyPrefix: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const next = args[i + 1];

    switch (arg) {
      case '--prompt':
      case '-p':
        options.prompt = next;
        i++;
        break;
      case '--negative':
      case '-n':
        options.negative = next;
        i++;
        break;
      case '--width':
      case '-W':
        options.width = parseInt(next, 10);
        i++;
        break;
      case '--height':
      case '-H':
        options.height = parseInt(next, 10);
        i++;
        break;
      case '--steps':
        options.steps = parseInt(next, 10);
        i++;
        break;
      case '--cfg':
        options.cfg = parseFloat(next);
        i++;
        break;
      case '--seed':
        options.seed = parseInt(next, 10);
        i++;
        break;
      case '--output':
      case '-o':
        options.output = next;
        i++;
        break;
      case '--workflow':
      case '-w':
        options.workflow = next;
        i++;
        break;
      case '--server':
      case '-s':
        options.server = next;
        i++;
        break;
      case '--checkpoint':
      case '-c':
        options.checkpoint = next;
        i++;
        break;
      case '--no-pony-prefix':
        options.noPonyPrefix = true;
        break;
      case '--help':
      case '-h':
        printHelp();
        process.exit(0);
        break;
    }
  }

  if (!options.prompt) {
    console.error('❌ 错误: 请提供 --prompt 或 -p 参数');
    printHelp();
    process.exit(1);
  }

  return options;
}

function printHelp() {
  console.log(`
用法: node comfyui_pony_client.js [选项]

选项:
  -p, --prompt <text>      图像描述（必填）
  -n, --negative <text>    反向提示词
  -W, --width <number>     图片宽度 (默认: ${DEFAULT_WIDTH})
  -H, --height <number>    图片高度 (默认: ${DEFAULT_HEIGHT})
  --steps <number>         采样步数 (默认: ${DEFAULT_STEPS})
  --cfg <number>           CFG Scale (默认: ${DEFAULT_CFG})
  --seed <number>          随机种子，-1=随机 (默认: ${DEFAULT_SEED})
  -o, --output <path>      输出文件路径 (默认: ${DEFAULT_OUTPUT})
  -w, --workflow <path>    工作流 JSON 文件 (默认: ${DEFAULT_WORKFLOW})
  -s, --server <address>   ComfyUI 服务器地址 (默认: ${DEFAULT_SERVER})
  -c, --checkpoint <name>  覆盖 Checkpoint 模型名称
  --no-pony-prefix         不自动添加 Pony 质量标签
  -h, --help               显示帮助

示例:
  node comfyui_pony_client.js -p "a cute anime girl, cherry blossoms"
  node comfyui_pony_client.js -p "赛博朋克城市夜景" -W 1216 -H 832 --steps 40
  node comfyui_pony_client.js -p "furry character" --seed 12345 -o ./furry.png
  node comfyui_pony_client.js -p "portrait" -c "myPonyModel_v2.safetensors"
`);
}

// ==================== 入口 ====================
if (require.main === module) {
  (async () => {
    try {
      const options = parseArgs();
      await generateImage(options);
    } catch (err) {
      console.error('❌ 错误:', err.message);
      process.exit(1);
    }
  })();
}

module.exports = { generateImage };
