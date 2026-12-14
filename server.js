#!/usr/bin/env node
/**
 * 双师双能型教师认定系统 · 本地静态服务器
 *
 * 零第三方依赖，需要 Node.js 18 或更高版本。
 *
 * 用法：
 *   node server.js                 启动并自动打开浏览器
 *   node server.js --no-open       只启动服务，不打开浏览器
 *   node server.js --port 9000     指定端口（默认 8899）
 *   node server.js --host 0.0.0.0  允许局域网访问（默认仅本机）
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const PROJECT_ROOT = __dirname;
const PUBLIC_DIR = fs.existsSync(path.join(PROJECT_ROOT, 'public'))
  ? path.join(PROJECT_ROOT, 'public')
  : PROJECT_ROOT;

const DEFAULT_PORT = 8899;
const DEFAULT_HOST = '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.zip': 'application/zip',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};

/* ------------------------------------------------------------------ */
/* 参数解析                                                            */
/* ------------------------------------------------------------------ */

function parseArgs(argv) {
  const opts = {
    port: process.env.PORT || DEFAULT_PORT,
    host: process.env.HOST || DEFAULT_HOST,
    open: process.env.NO_OPEN !== '1',
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    let value;

    if (arg === '-h' || arg === '--help') {
      opts.help = true;
    } else if (arg === '--no-open') {
      opts.open = false;
    } else if (arg === '--open') {
      opts.open = true;
    } else if (arg === '-p' || arg === '--port' || arg === '--host') {
      value = argv[++i];
      if (value === undefined || value.startsWith('-')) {
        failWith(`参数 ${arg} 缺少取值。`);
      }
      if (arg === '--host') {
        opts.host = value;
      } else {
        opts.port = value;
      }
    } else if (arg.startsWith('--port=')) {
      opts.port = arg.slice('--port='.length);
    } else if (arg.startsWith('--host=')) {
      opts.host = arg.slice('--host='.length);
    } else if (arg.startsWith('-p') && arg.length > 2) {
      opts.port = arg.slice(2);
    } else {
      failWith(`无法识别的参数：${arg}`);
    }
  }

  const port = Number(opts.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    failWith(`端口无效：${opts.port}（应为 1–65535 之间的整数）。`);
  }
  opts.port = port;

  return opts;
}

function failWith(message) {
  console.error(`\n[启动失败] ${message}\n`);
  printHelp();
  process.exit(1);
}

function printHelp() {
  console.log(`
双师双能型教师认定系统 · 本地静态服务器

用法：
  node server.js [选项]
  npm start

选项：
  -p, --port <端口>   监听端口，默认 8899（也可用环境变量 PORT）
      --host <地址>   监听地址，默认 127.0.0.1（也可用环境变量 HOST）
      --no-open       启动后不自动打开浏览器
      --open          启动后自动打开浏览器（默认）
  -h, --help          显示本帮助

示例：
  node server.js --port 9000
  node server.js --host 0.0.0.0 --no-open
`);
}

/* ------------------------------------------------------------------ */
/* 静态文件服务                                                        */
/* ------------------------------------------------------------------ */

function isHiddenSegment(segment) {
  return segment.startsWith('.') || segment === 'node_modules';
}

function resolveRequestPath(requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl, 'http://localhost').pathname);
  } catch {
    return { error: 400, message: '请求地址无法解析。' };
  }

  if (pathname.includes('\0')) {
    return { error: 400, message: '请求地址包含非法字符。' };
  }

  const relative = pathname.replace(/^[/\\]+/, '');
  if (relative.split(/[\\/]+/).some(isHiddenSegment)) {
    return { error: 404, message: '该资源不可通过本地服务器访问。' };
  }

  const filePath = path.resolve(PUBLIC_DIR, relative);
  const rootPrefix = PUBLIC_DIR.endsWith(path.sep) ? PUBLIC_DIR : PUBLIC_DIR + path.sep;
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(rootPrefix)) {
    return { error: 403, message: '不允许访问项目目录之外的文件。' };
  }

  return { filePath };
}

async function handleRequest(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Allow': 'GET, HEAD',
      'Content-Length': Buffer.byteLength('405 Method Not Allowed')
    });
    res.end('405 Method Not Allowed');
    return;
  }

  const resolved = resolveRequestPath(req.url);
  if (resolved.error) {
    sendErrorPage(res, resolved.error, resolved.message);
    return;
  }

  try {
    let filePath = resolved.filePath;
    let stat = await fsp.stat(filePath);

    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fsp.stat(filePath);
    }

    if (!stat.isFile()) {
      sendErrorPage(res, 404);
      return;
    }

    sendFile(req, res, filePath, stat);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') {
      sendErrorPage(res, 404);
    } else if (err.code === 'EACCES' || err.code === 'EPERM') {
      sendErrorPage(res, 403);
    } else {
      console.error('[请求处理失败]', err.message);
      sendErrorPage(res, 500);
    }
  }
}

function sendFile(req, res, filePath, stat) {
  const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';

  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', (err) => {
    console.error('[读取文件失败]', filePath, err.message);
    res.destroy();
  });
  stream.pipe(res);
}

function sendErrorPage(res, status, message) {
  const titles = {
    400: '请求无效',
    403: '禁止访问',
    404: '页面不存在',
    500: '服务器错误'
  };
  const title = titles[status] || '出错了';
  const detail = message || '请检查访问地址，或回到首页重试。';
  const body = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${status} ${title}</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    background: #f5f5f5; color: #1f1f1f;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
                 "Microsoft YaHei", Arial, sans-serif;
  }
  main { padding: 32px; text-align: center; }
  h1 { margin: 0 0 12px; font-size: 42px; color: #1677ff; }
  p { margin: 8px 0; color: #595959; }
  a { color: #1677ff; text-decoration: none; }
  a:hover { text-decoration: underline; }
</style>
</head>
<body>
<main>
  <h1>${status}</h1>
  <p>${title}</p>
  <p>${detail}</p>
  <p><a href="/">返回首页</a></p>
</main>
</body>
</html>`;

  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

/* ------------------------------------------------------------------ */
/* 启动与退出                                                          */
/* ------------------------------------------------------------------ */

function formatDisplayHost(host) {
  if (host === '0.0.0.0' || host === '::') return '127.0.0.1';
  return host.includes(':') ? `[${host}]` : host;
}

function openBrowser(url) {
  try {
    let command;
    let args;

    if (process.platform === 'win32') {
      command = 'cmd.exe';
      args = ['/c', 'start', '', url];
    } else if (process.platform === 'darwin') {
      command = 'open';
      args = [url];
    } else {
      command = 'xdg-open';
      args = [url];
    }

    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.on('error', () => {
      /* 打不开浏览器不影响服务，用户可手动访问地址 */
    });
    child.unref();
  } catch {
    /* 忽略打开浏览器失败 */
  }
}

function printBanner(url) {
  const line = '─'.repeat(52);
  console.log('');
  console.log(line);
  console.log('  双师双能型教师认定系统 · 本地预览');
  console.log(line);
  console.log(`  访问地址    ${url}`);
  console.log(`  静态目录    ${PUBLIC_DIR}`);
  console.log('  停止服务    按 Ctrl + C');
  console.log(line);
  console.log('');
}

function startServer(opts) {
  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error('[未捕获的请求错误]', err);
      if (!res.headersSent) sendErrorPage(res, 500);
      else res.destroy();
    });
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[启动失败] 端口 ${opts.port} 已被占用。`);
      console.error(`请换一个端口重试，例如：node server.js --port ${opts.port + 1}\n`);
    } else if (err.code === 'EACCES') {
      console.error(`\n[启动失败] 没有权限监听端口 ${opts.port}，请改用 1024 以上的端口。\n`);
    } else {
      console.error(`\n[启动失败] ${err.message}\n`);
    }
    process.exit(1);
  });

  server.listen(opts.port, opts.host, () => {
    const url = `http://${formatDisplayHost(opts.host)}:${opts.port}/`;
    printBanner(url);
    if (opts.open) openBrowser(url);
  });

  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    console.log('\n正在停止服务…');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

/* ------------------------------------------------------------------ */

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  startServer(opts);
}

main();
