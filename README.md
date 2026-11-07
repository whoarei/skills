# Skills

个人 Codex skills 集合。

## rtd-html-docs

生成或统一 Read the Docs 风格的单文件 HTML 文档，适合技术方案、API 说明、部署和操作手册。

- 首次打开默认橙色，提供 10 套配色并记住读者选择。
- 左侧目录、当前章节高亮及窄屏布局。
- 表格、代码、提示框和图表统一配色。
- 打印 / 保存 PDF 沿用当前配色，自动展开折叠内容。
- 模板内嵌样式与脚本，支持离线阅读。

[Skill 说明](rtd-html-docs/SKILL.md) · [设计与输入约定](rtd-html-docs/references/design-guide.md)

![橙色默认主题预览](rtd-html-docs/assets/preview.png)

## 安装与使用

可让 Codex 使用 skill-installer 从本仓库安装：

```text
使用 $skill-installer，安装 https://github.com/whoarei/skills/tree/main/rtd-html-docs
```

安装后调用：

```text
使用 $rtd-html-docs，把这份 Markdown 生成为 HTML 技术文档。
```

## 文件与验证

`rtd-html-docs/assets/document.html` 保存通用模板，`scripts/render.mjs` 按 JSON 内容生成文档，`scripts/verify.mjs` 检查目录、配色记忆、窄屏和 PDF 打印。

生成工具使用 Node.js；浏览器验证工具需要现有的 Playwright 和 Chromium 浏览器。交付的 HTML 文件本身无需这些运行依赖。
