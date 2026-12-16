/**
 * 通知渠道发送器：log / feishu / wecom / generic webhook。
 * - webhook URL 不存库，只存 env 变量名（webhook_env），运行时从进程环境读取
 * - mock 模式只返回意图，不发真实网络请求
 * - 发送失败抛错由上层记录，不静默吞错
 */
export type Channel = 'log' | 'feishu' | 'wecom' | 'generic';

export interface NotifyOptions {
  channel: Channel;
  message: string;
  webhookEnv?: string | null;
  mock?: boolean;
  title?: string;
}

export interface NotifyResult {
  sent: boolean;
  detail: string;
}

/** 按渠道构造请求体。 */
function payloadFor(channel: Channel, message: string, title?: string): Record<string, unknown> {
  switch (channel) {
    case 'feishu':
      return { msg_type: 'text', content: { text: title ? `${title}\n${message}` : message } };
    case 'wecom':
      return { msgtype: 'text', text: { content: title ? `${title}\n${message}` : message } };
    case 'generic':
      return { title: title ?? 'AI Workbench 告警', message, time: new Date().toISOString() };
    case 'log':
      return { message };
  }
}

export async function notify(options: NotifyOptions): Promise<NotifyResult> {
  const { channel, message, title } = options;
  if (options.mock) {
    return { sent: false, detail: `[mock:notify:${channel}] ${message.slice(0, 120)}` };
  }
  if (channel === 'log') {
    console.log(`[alert] ${title ? title + ' · ' : ''}${message}`);
    return { sent: true, detail: 'logged' };
  }

  const url = options.webhookEnv ? process.env[options.webhookEnv] : undefined;
  if (!url) {
    throw new Error(`通知渠道 ${channel} 的 webhook 未配置：请在 .env.local 设置 ${options.webhookEnv ?? '(未指定变量名)'}`);
  }
  // 只做基本协议校验，避免把密钥误当 URL 发送
  if (!/^https?:\/\//i.test(url)) throw new Error(`${options.webhookEnv} 不是合法的 http(s) webhook URL`);

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payloadFor(channel, message, title)),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`webhook 返回 HTTP ${res.status}`);
  return { sent: true, detail: `HTTP ${res.status}` };
}
