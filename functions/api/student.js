// EdgeOne Pages Functions（兼容 Cloudflare Pages Functions 语法）
// 读取私有仓库 wwddmm018/homework-data，仅返回请求学生本人的数据。
// GITHUB_TOKEN 通过项目环境变量(密钥)注入，绝不出现于前端代码。

export async function onRequest(context) {
  const { request, env } = context
  const url = new URL(request.url)
  const name = (url.searchParams.get('name') || '').trim()
  const no = (url.searchParams.get('no') || '').trim()
  const token = env.GITHUB_TOKEN
  if (!token) return json({ ok: false, msg: '服务端未配置 GITHUB_TOKEN' })

  const REPO = 'wwddmm018/homework-data'
  const API = `https://api.github.com/repos/${REPO}/contents/`
  const auth = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'hw-parent-fn'
  }

  async function gh(path) {
    const r = await fetch(API + path, { headers: auth })
    if (!r.ok) return null
    const j = await r.json()
    if (!j.content) return null
    return decode(j.content)
  }

  // —— 校验学生（姓名 + 学号 与仓库名单一一对应）——
  const students = await gh('students.json') || []
  const stu = students.find(s => s.name === name && (s.studentNo || s.studentId) === no)
  if (!stu) return json({ ok: false, msg: '未找到该学生，请核对姓名与学号（学号为28开头）' })
  const id = stu.id, cid = stu.classId

  // —— 今日作业：从 records/<今日>.json 取该生所在班级的项 ——
  const date = new Date().toISOString().slice(0, 10)
  const ym = date.slice(0, 7)
  const rec = await gh(`records/${ym}/${date}.json`)
  const today = []
  if (rec && rec.items) {
    for (const it of rec.items) {
      const subs = it.submittedIds || []
      const belongs = it.classId ? it.classId === cid : subs.includes(name)
      if (!belongs) continue
      today.push({ type: it.type, done: subs.includes(id) || subs.includes(name) })
    }
  }

  // —— 成绩：兼容两种格式 ——
  const scoresRaw = await gh('scores.json') || []
  const scores = []
  for (const s of scoresRaw) {
    if (s.scores && typeof s.scores === 'object') {
      if (id in s.scores) scores.push({ exam: s.examName || s.examType, date: s.date, score: s.scores[id] })
    } else if (s.studentId === id) {
      scores.push({ exam: s.examType, date: s.date, score: s.score })
    }
  }
  scores.sort((a, b) => (b.date || '').localeCompare(a.date || ''))

  // —— 历次上交：从 history.json 取该生对应内容 ——
  const histRaw = await gh('history.json')
  const history = (histRaw && histRaw.byType && histRaw.byType[id]) || []

  return json({
    ok: true,
    student: { name: stu.name, studentNo: stu.studentNo || stu.studentId, classId: cid },
    today, scores, history
  })
}

// base64 解码（不使用 Buffer，兼容 Workers / EdgeOne 运行时）
function decode(b64) {
  const bin = atob((b64 || '').replace(/\s/g, ''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder('utf-8').decode(bytes)
}
function json(o) {
  return new Response(JSON.stringify(o), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  })
}
