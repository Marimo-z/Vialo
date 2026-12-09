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
- 导出：自包含 HTML

任务列表：

- [x] 只读模式拦截表格与分割线
- [x] 排版向 Typora 靠拢
- [ ] 继续打磨导出 PDF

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
| PDF 导出 | 规划中 | 进行中 |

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
