import { currentLang, type Lang } from "../shared/i18n"

export const GUIDE_ID = "builtin:markdown-guide"

const lessons = {
  zh: [
    "用几个符号就能排版。先看代码框里的写法，再看下方效果。用大纲跳转，按 Ctrl+F 查找。想动手试试？选择「创建练习文档」。",
    "标题|行首输入一到六个 #，留一个空格再写标题。试试把三级标题改成二级，在大纲中观察层级。",
    "文本格式|用成对的符号包住文字。选中文字后按 Ctrl+B 加粗，按 Ctrl+I 倾斜。",
    "段落与换行|实时编辑时按 Enter 换段，按 Shift + Enter 在段内换行。反斜杠可以让星号按原样显示。",
    "列表与任务|短横线后留空格，缩进可创建子项。把方括号里的空格改成 x 就能标记完成。",
    "引用与提示|用 > 引用原文，连续两个 > 嵌套引用。用 [!NOTE] 标出补充说明。",
    "链接与图片|方括号写链接文字，圆括号写地址。图片前加 !，把示例路径换成相对于文稿的真实图片路径。",
    "行内代码与代码块|反引号包住短代码。独立代码块用三枚反引号围住，首行可指定语言。",
    "表格|竖线分列，第二行的冒号控制左、中、右对齐。在练习文档中点击单元格可使用表格工具。",
    "数学公式|行内公式用一对 $，独立公式用两行 $$ 包围。若只显示源码，请检查 Markdown 设置。",
    "Mermaid 流程图|代码块语言写 mermaid，用箭头连接步骤。尝试添加一个节点。图表显示取决于 Mermaid 设置。",
    "目录与文档属性|将 --- 围住的属性放在文件最开头。单独一行写 [TOC]，即可按标题生成目录。",
    "在 Vialo 中练习|按 Ctrl+\\ 切换源码，Ctrl+Shift+\\ 对照预览，Ctrl+Shift+J 进入专注模式。练习文档只有在你保存后才会成为文件。",
    "清晨的车站|出发|到达|站台|时间|车票|记得带水。|图片|示例写法|显示效果",
  ],
  "zh-TW": [
    "先看程式碼框裡的寫法，再看下方效果。用大綱跳轉，按 Ctrl+F 搜尋。選擇「建立練習文件」即可動手試試。",
    "標題|行首輸入一至六個 #，留一個空格再寫標題。改變井字號數量，觀察大綱層級。",
    "文字格式|用成對的符號包住文字。選取文字後按 Ctrl+B 加粗，按 Ctrl+I 斜體。",
    "段落與換行|即時編輯時按 Enter 換段，按 Shift + Enter 在段內換行。反斜線可讓星號照原樣顯示。",
    "清單與工作|短橫線後留空格，縮排可建立子項目。在方括號中填入 x 表示完成。",
    "引用與提示|用 > 引用，連續兩個 > 巢狀引用。用 [!NOTE] 標出補充說明。",
    "連結與圖片|方括號寫文字，圓括號寫網址。圖片前加 !，將範例路徑換成相對於文件的圖片路徑。",
    "行內程式碼與區塊|用反引號包住短程式碼。區塊用三個反引號圍住，首行可指定語言。",
    "表格|直線分欄，第二行的冒號控制靠左、置中或靠右。點選練習文件中的儲存格可使用表格工具。",
    "數學公式|行內公式用一對 $，獨立公式用兩行 $$ 圍住。若只顯示原始碼，請檢查 Markdown 設定。",
    "Mermaid 流程圖|程式碼區塊語言填 mermaid，以箭頭連接步驟。請確認已開啟 Mermaid。",
    "目錄與文件屬性|將 --- 包住的屬性放在檔案最前面。單獨一行寫 [TOC] 即可產生目錄。",
    "在 Vialo 中練習|按 Ctrl+\\ 切換原始碼，Ctrl+Shift+\\ 分欄預覽，Ctrl+Shift+J 進入專注模式。練習文件需要另行儲存。",
    "清晨的車站|出發|抵達|月台|時間|車票|記得帶水。|圖片|範例寫法|顯示效果",
  ],
  en: [
    "Read the Markdown in each code block, then compare the result below. Navigate with the outline or Ctrl+F. Choose Create practice document to try the examples.",
    "Headings|Start a line with one to six # signs and a space. Change the level and watch the outline.",
    "Text formatting|Wrap words in matching delimiters. Select text and use Ctrl+B for bold or Ctrl+I for italics.",
    "Paragraphs and breaks|In live editing, Enter starts a paragraph and Shift + Enter breaks a line. A backslash escapes the next asterisk.",
    "Lists and tasks|Leave a space after the dash. Indent a child item. Replace the space inside brackets with x to complete a task.",
    "Quotes and alerts|Start a quote with > and nest another with >>. Put [!NOTE] on the first quoted line for a note.",
    "Links and images|Put the label in brackets and the URL in parentheses. Prefix an image with ! and use a real path relative to the document.",
    "Inline and fenced code|Wrap inline code in backticks. Fence a block with three backticks and add the language on the opening line.",
    "Tables|Pipes separate cells. Colons in the second row set left, center or right alignment. Click a practice cell to use the table tools.",
    "Math|Use a pair of $ signs inline or two lines of $$ around a display equation. Check Markdown settings if you see raw text.",
    "Mermaid diagrams|Set the code language to mermaid and connect steps with arrows. Enable Mermaid in settings to render it.",
    "Contents and metadata|Place the fields between --- lines at the very start of a file. Put [TOC] on its own line to list headings.",
    "Practice in Vialo|Use Ctrl+\\ for source, Ctrl+Shift+\\ for split preview and Ctrl+Shift+J for focus. Save your practice document to keep it as a file.",
    "The morning train|Depart|Arrive|Platform|Time|Ticket|Bring water.|Photo|Markdown|Result",
  ],
  ja: [
    "コードの書き方と下の表示例を比べましょう。アウトラインや Ctrl+F で移動できます。「練習用文書を作成」で試せます。",
    "見出し|行頭に # を1〜6個と空白を入れます。数を変えてアウトラインを確認しましょう。",
    "文字の装飾|記号で文字を囲みます。選択して Ctrl+B で太字、Ctrl+I で斜体にできます。",
    "段落と改行|ライブ編集では Enter で段落を分け、Shift + Enter で改行します。バックスラッシュで記号をそのまま表示します。",
    "リストとタスク|ハイフンの後に空白を入れ、字下げで子項目を作ります。角括弧内の空白を x にすると完了です。",
    "引用と注記|引用は >、入れ子は >> で始めます。注記には [!NOTE] を使います。",
    "リンクと画像|角括弧に説明、丸括弧に URL を入れます。画像は先頭に ! を付け、文書からの相対パスを指定します。",
    "コード|短いコードはバッククォートで囲みます。ブロックは3個ずつで囲み、先頭に言語を指定します。",
    "表|縦棒で列を分け、2行目のコロンで配置を指定します。練習用文書のセルをクリックすると表ツールが使えます。",
    "数式|文中では $ で囲み、独立した数式には前後の行に $$ を書きます。Markdown 設定を確認してください。",
    "Mermaid 図|コードの言語に mermaid を指定し、矢印で接続します。設定で Mermaid を有効にしてください。",
    "目次と文書情報|--- で囲んだ情報をファイルの先頭に置きます。[TOC] を単独行に書くと目次になります。",
    "Vialo で練習|Ctrl+\\ でソース、Ctrl+Shift+\\ で分割表示、Ctrl+Shift+J で集中モードに切り替えます。練習用文書は別途保存してください。",
    "朝の駅|出発|到着|ホーム|時刻|切符|水を忘れずに。|写真|書き方|表示例",
  ],
  ko: [
    "코드 블록의 문법과 아래 결과를 비교하세요. 개요나 Ctrl+F로 이동하고 ‘연습 문서 만들기’로 직접 연습할 수 있습니다.",
    "제목|줄 앞에 #을 1~6개 쓰고 한 칸 띄우세요. 개수를 바꾸고 개요를 확인하세요.",
    "텍스트 서식|기호로 단어를 감싸세요. 선택 후 Ctrl+B는 굵게, Ctrl+I는 기울임꼴입니다.",
    "단락과 줄바꿈|실시간 편집에서 Enter로 새 단락을 시작하고 Shift + Enter로 줄을 바꿉니다. 역슬래시로 기호를 그대로 표시합니다.",
    "목록과 할 일|하이픈 뒤에 공백을 두고 하위 항목을 들여 씁니다. 대괄호 안의 공백을 x로 바꾸면 완료됩니다.",
    "인용과 알림|인용은 >, 중첩 인용은 >>로 시작합니다. 참고 사항에는 [!NOTE]를 사용하세요.",
    "링크와 이미지|대괄호에는 설명, 소괄호에는 주소를 씁니다. 이미지는 앞에 !를 붙이고 문서 기준 상대 경로를 사용하세요.",
    "코드|짧은 코드는 백틱으로 감쌉니다. 블록은 백틱 세 개씩으로 감싸고 첫 줄에 언어를 지정합니다.",
    "표|세로줄로 열을 구분하고 둘째 줄의 콜론으로 정렬합니다. 연습 문서에서 셀을 클릭하면 표 도구를 쓸 수 있습니다.",
    "수식|본문 수식은 $로 감싸고 독립 수식은 위아래 줄에 $$를 씁니다. Markdown 설정을 확인하세요.",
    "Mermaid 순서도|코드 언어를 mermaid로 지정하고 화살표로 단계를 연결합니다. 설정에서 Mermaid를 켜세요.",
    "목차와 문서 속성|---로 감싼 속성을 파일 맨 앞에 둡니다. [TOC]를 한 줄에 단독으로 쓰면 목차가 생성됩니다.",
    "Vialo 연습|Ctrl+\\는 소스, Ctrl+Shift+\\는 분할 미리 보기, Ctrl+Shift+J는 집중 모드입니다. 연습 문서는 따로 저장하세요.",
    "아침 기차|출발|도착|승강장|시간|승차권|물을 챙기세요.|사진|문법|결과",
  ],
} satisfies Record<Lang, string[]>

export function guideContent(title: string, lang = currentLang()) {
  const lines = lessons[lang]
  const [trip, start, end, platform, time, ticket, note, photo, syntax, result] = lines[13].split("|")
  const samples = [
    "### " + trip + "\n\n#### " + start,
    "**" + trip + "** · *" + start + "* · ~~08:00~~ 08:30",
    start + "  \n" + end + "\n\n\\*" + ticket + "\\*\n\n---",
    "- " + trip + "\n  - " + ticket + "\n\n1. " + start + "\n2. " + end + "\n\n- [x] " + ticket + "\n- [ ] " + photo,
    "> " + trip + "\n>\n>> " + note + "\n\n> [!NOTE]\n> " + note,
    "[Markdown](https://commonmark.org/)\n\n![" + photo + "](./images/train.jpg)",
    "`console.log`\n\n```js\nconsole.log('Vialo')\n```",
    "| " + trip + " | " + platform + " | " + time + " |\n| :--- | :---: | ---: |\n| " + start + " | 2 | 08:30 |\n| " + end + " | 5 | 09:15 |",
    "$a^2 + b^2 = c^2$\n\n$$\n\\frac{1}{2} + \\frac{1}{2} = 1\n$$",
    "```mermaid\nflowchart LR\n  A[" + start + "] --> B[" + end + "]\n```",
    "---\ntitle: " + trip + "\n---\n\n[TOC]\n\n# " + trip + "\n\n## " + start,
  ]
  let text = "# " + title + "\n\n" + lines[0] + "\n\n"
  const copies: { pos: number; code: string; label: string }[] = []
  for (const [i, lesson] of lines.slice(1, 13).entries()) {
    const [label, explanation] = lesson.split("|")
    text += "## " + (i + 1) + ". " + label + "\n\n" + explanation + "\n\n"
    const code = samples[i]
    if (!code) continue
    text += "**" + syntax + "**"
    copies.push({ pos: text.length, code, label })
    text += "\n\n~~~~markdown\n" + code + "\n~~~~\n\n"
    // Do not load a fictitious image or repeat document-level metadata in the guide.
    const preview = i === 5 ? code.split("\n")[0] : i === 10 ? "" : code
    if (preview) text += "**" + result + "**\n\n" + preview + "\n\n"
  }
  const practice = ["# " + trip, ...samples.slice(1, 9).filter((_, i) => i !== 4)].join("\n\n") + "\n"
  return { text, copies, practice }
}
