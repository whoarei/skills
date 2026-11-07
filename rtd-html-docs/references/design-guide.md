# 样式、内容与输入约定

## 页面与组件

模板来自用户确认的 Read the Docs 风格文档。桌面侧栏宽 300px，正文最大宽 1100px；760px 以下切换为顶部目录。以正文可读性为准调整内容宽度，避免用字体缩小来容纳长表格。

| 内容 | 复用结构 |
| --- | --- |
| 正文段落 | `p`、`ul`、`ol`，章节标题由渲染器生成 |
| 次级标题 | `h3`、`h4`，保持有序层级 |
| 提示 / 警告 | `div.callout` / `div.callout.amber`，用文字说明含义 |
| 参数与对照表 | `div.table-wrap > table`，包含 `thead` 与 `tbody` |
| 行内代码 | `code`；转义代码中的 HTML 字符 |
| 代码块 | `pre > code`；保留缩进和换行 |
| 折叠示例 | `details > summary`，打印自动展开 |
| 关系图 | `figure > div.diagram > svg`，为 SVG 提供标题和描述 |
| 宽架构图 | 为图容器增加 `architecture-diagram`，保留横向滚动与打印缩放 |
| 并列内容 | 按需要使用 `cards / card`、`two-col`、`steps / step` |
| 补充说明 | `p.small`、`p.caption` |

章节按实际内容组织，不复制参考文档的 14 章、项目名、历史版本或审核结论。用户只要求风格调整时不要改写技术内容。

## 颜色

配色的 CSS 变量和屏幕 / 打印行为以 `assets/document.html` 为唯一实现来源。不要只替换页头颜色，遗漏代码、表格或图表。

| ID | 名称 | 截图提取的主色 |
| --- | --- | --- |
| `apricot` | 橙色，默认 | `#ff8066` |
| `sky` | 蓝色 | `#3566f0` |
| `mint` | 绿色 | `#04bb9f` |
| `yellow` | 黄色 | `#ffcc38` |
| `pink` | 粉色 | `#fa70ab` |
| `lavender` | 紫色 | `#a25bff` |
| `classic` | 经典蓝 | 既有 RTD 配色 |
| `slate` | 石墨灰 | 既有灰色配色 |
| `forest` | 森林绿 | 既有绿色配色 |
| `dark` | 深色 | 深底浅字配色 |

`--theme-swatch` 和页头保留截图主色，链接与按钮使用满足可读性的深色变体。正文、侧栏和组件使用浅色衍生色。所有主题覆盖同时适用于屏幕与打印。`@media print` 只调整分页、字号、内容展开及目录隐藏，不重置当前颜色；设置 `print-color-adjust: exact` 保留背景与图表颜色。

SVG 优先使用这些变量，并提供合法的备用颜色，保证单独提取 SVG 时仍可阅读：

```html
<rect fill="var(--surface-raised, #fff)" />
<text fill="var(--ink, #404040)">模块</text>
<path stroke="var(--accent, #2980b9)" />
```

可用图表变量还有 `--accent-soft`、`--diagram-accent-line`、`--diagram-muted`、`--diagram-response`、`--diagram-line`、`--diagram-warning-bg`、`--diagram-warning-line`、`--diagram-extension-bg` 和 `--diagram-extension-line`。连线含义同时用标签、箭头和实 / 虚线表达，不仅靠颜色区分。

## 渲染器输入

`render.mjs` 读取如下 UTF-8 JSON。`title` 与非空 `sections` 为必填，其他字段可选。

```json
{
  "title": "服务部署手册",
  "project": "示例服务",
  "subtitle": "部署与维护",
  "documentId": "example-deployment",
  "updated": "2026-11-07",
  "version": "1.0",
  "eyebrow": "部署手册 / Linux",
  "introHtml": "<p class=\"lead\">说明部署范围与阅读对象。</p>",
  "footer": "示例服务部署文档",
  "sections": [
    {
      "id": "requirements",
      "title": "环境要求",
      "html": "<p>列出本次资料确认的环境要求。</p>"
    }
  ]
}
```

- `documentId` 用作本地配色存储标识；渲染器未收到该值时根据标题计算。更新同一文档时保持它稳定。
- `project` 未提供时使用文档标题；其余可选元数据缺失时省略，不填造日期、版本或审核状态。
- `sections[].id` 可省略，渲染器会生成无重复 ID。后续需要引用或更新的文档建议显式提供稳定 ID。
- `introHtml` 和 `sections[].html` 是由当前任务编写的 HTML 片段。将资料中的字面代码和文本转义后放入片段；元数据和标题由渲染器统一转义。
- 页面的目录和各章 `h2` 由渲染器生成。片段中从 `h3` 开始，不再增加 `h1` 或外层 `section`。
- `footer` 是普通文本。渲染器追加“单文件 HTML · 支持离线阅读与打印 / 保存 PDF”的说明。
- 生成完整 HTML 时，可直接以 `assets/document.html` 为外壳填入对应内容；交付前检查模板标记均已填写。默认橙色的根属性、选项和脚本回退值应保持一致。
