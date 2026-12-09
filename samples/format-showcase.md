---
title: Vialo 格式展示
tags: demo, typography
date: 2026-03-09
---

# Vialo 格式展示

用于对照 Typora 查看标题、列表、代码、表格、公式、任务与分割线等渲染效果。

## 一、文本与强调

普通段落：轻量 Markdown 编辑器应把阅读节奏放在第一位——行距够松、块间距稳定、链接与正文有区分。

你可以写 **加粗**、*斜体*、~~删除线~~、`行内代码`，以及 [链接文字](https://github.com/)。

> 这是引用块。适合放提示、摘录或次要说明，左边一条竖线即可，不必抢正文的颜色。

---

## 二、标题层级

### 三级标题

#### 四级标题

##### 五级标题

###### 六级标题

## 三、列表

有序列表：

1. 准备环境：JDK、Maven、Node
2. 拉取仓库并安装依赖
3. 修改配置后启动

无序列表：

- 侧栏：文件 / 大纲 / 搜索
- 编辑：实时预览与源码
- 导出：HTML 或可搜索的 PDF

任务列表：

- [x] 只读模式拦截表格与分割线
- [x] 排版向 Typora 靠拢
- [ ] 打印为 PDF 后搜索“跨页校验”

嵌套列表：

1. 后端
   - Spring Boot
   - Redis
2. 前端
   - Vue 3
   - TypeScript

## 四、图片（徽章建议写在同一行）

同一行会横排，更接近 Typora：

![Vue](https://img.shields.io/badge/Vue-3.x-42b883) ![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.x-6db33f) ![MySQL](https://img.shields.io/badge/MySQL-8.x-4479a1) ![Redis](https://img.shields.io/badge/Redis-7.x-dc382d)

单独一行仍是块级，适合大图：

![Vialo](../src/assets/brand/vialo-mark.svg)

## 五、代码

行内：`tenant.enable = false`

围栏代码：

```ts
export type Settings = {
  theme: "system" | "light" | "dark"
  readOnlyMode: boolean
  fontSize: number
}

export function greet(name: string) {
  // 注释应可辨认，又不压过代码
  return `Hello, ${name}`
}
```

```yaml
tenant:
  enable: false
# 多租户相关配置可整段注释
```

```bash
npm install
npm run tauri dev
```

## 六、表格

| 模块 | 说明 | 状态 |
| :--- | :--- | :---: |
| 实时预览 | 光标处露源码 | 完成 |
| 只读模式 | 禁止改正文 / 表格 / 分割线 | 完成 |
| PDF 导出 | 在打印窗口选择 PDF 目标 | 可用 |

## 七、公式与图

行内公式：$E = mc^2$

块级公式：

$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
$$

```math
\int_0^1 x^2 \, dx = \frac{1}{3}
```

Mermaid：

```mermaid
flowchart LR
  A[打开文件夹] --> B[编辑 Markdown]
  B --> C[实时预览]
  B --> D[导出 HTML]
```

## 八、分割线与收尾

上面和下面都有水平分割线。只读模式下应始终显示为线条，而不是可编辑的 `---`。

---

脚注示例[^1]。

[^1]: 这是脚注定义，可在文末查看。

### 官方文档（引用 + 链接）

> [RuoYi-Vue-Plus](https://plus-doc.dromara.org)
>
> [Vialo](https://github.com/)

## 九、跨页长表

在「文件 → 导出 PDF（打印）」中选用 A4。下表应自然换页，每页重复表头；在 PDF 内搜索“跨页校验”并检查各行编号及最后一行。

| 校验编号 | 排版检查项 | 样本文字 |
| :--- | :--- | :--- |
| V-001 | 首页 | 跨页校验从这里开始 |
| V-002 | 普通段落 | 春风又绿江南岸 |
| V-003 | 中文标点 | 引号“测试”，括号（测试）。 |
| V-004 | 中英混排 | Markdown 与 PDF |
| V-005 | 短代码 | `const answer = 42` |
| V-006 | 加粗 | **这是强调内容** |
| V-007 | 斜体 | *italic text* |
| V-008 | 行内公式 | $a^2+b^2=c^2$ |
| V-009 | 数值 | 1,024.75 |
| V-010 | 日期 | 2026-03-09 |
| V-011 | 多句文本 | 海边的灯塔亮了。渔船回港了。 |
| V-012 | 英文标点 | red, green & blue |
| V-013 | 换行 | 这一格的长句应在列内自动换行，不裁掉底部文字。 |
| V-014 | 路径 | `notes/archive/2026/report.md` |
| V-015 | 负数 | −512 |
| V-016 | 分数 | $1/3$ |
| V-017 | 拼音 | chūn fēng |
| V-018 | 单位 | 16 mm |
| V-019 | 颜色 | 琥珀色与墨绿色 |
| V-020 | 百分比 | 87.5% |
| V-021 | 搜索标记 | 跨页校验中段 |
| V-022 | 列对齐 | 数字与文字保持一致的内边距 |
| V-023 | 连字符 | pre-release |
| V-024 | 序号 | 第一章、第二章、第三章 |
| V-025 | 重音 | résumé |
| V-026 | 箭头 | 输入 → 输出 |
| V-027 | 地址 | `vialo.example` |
| V-028 | 空格 | PDF export |
| V-029 | 方括号 | [草稿] |
| V-030 | 章节 | 打印与归档 |
| V-031 | 时间 | 09:30 |
| V-032 | 省略号 | 故事还没有结束…… |
| V-033 | 数学符号 | 半径 $r$ |
| V-034 | 编码 | UTF-8 |
| V-035 | 跨页行 | 同一行的编号和正文应出现在同一页。 |
| V-036 | 季节 | 春夏秋冬 |
| V-037 | 地名 | 杭州 · 苏州 |
| V-038 | 标记 | 可复制的文字 |
| V-039 | 批注 | 续页表头在本行上方 |
| V-040 | 末行 | 跨页校验结束 |
