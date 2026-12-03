import {CodeBlockLowlight, CodeBlockLowlightOptions} from "@tiptap/extension-code-block-lowlight";
import tippy, {type Instance} from "tippy.js";
import {isActive} from "../util/isActive.ts";
import {TextSelection} from "prosemirror-state";
import {textblockTypeInputRule} from "../util/textblockTypeInputRule.ts";
import {NodeSelection, Selection} from '@tiptap/pm/state';
import {Node} from '@tiptap/pm/model';
import {AiModelManager} from "../ai/AiModelManager.ts";
import {DefaultAiMessageListener} from "../ai/core/DefaultAiMessageListener.ts";
import {t} from "i18next";

export type LanguageItem = {
    name: string;
    value: string;
    alias?: string[];
};

export const languages = [
    {name: 'Auto', value: 'auto'},
    {name: 'Plain Text', value: 'plaintext', alias: ['text', 'txt']},
    {name: 'Bash', value: 'bash', alias: ['sh']},
    {name: 'BASIC', value: 'basic', alias: []},
    {name: 'C', value: 'c', alias: ['h']},
    {name: 'Clojure', value: 'clojure', alias: ['clj', 'edn']},
    {name: 'CMake', value: 'cmake', alias: ['cmake.in']},
    {
        name: 'CoffeeScript',
        value: 'coffeescript',
        alias: ['coffee', 'cson', 'iced'],
    },
    {
        name: 'C++',
        value: 'cpp',
        alias: ['cc', 'c++', 'h++', 'hpp', 'hh', 'hxx', 'cxx'],
    },
    {name: 'C#', value: 'csharp', alias: ['cs', 'c#']},
    {name: 'CSS', value: 'css', alias: []},
    {name: 'Dart', value: 'dart', alias: []},
    {name: 'Delphi', value: 'delphi', alias: ['dpr', 'dfm', 'pas', 'pascal']},
    {name: 'Dockerfile', value: 'dockerfile', alias: ['docker']},
    {name: 'Erlang', value: 'erlang', alias: ['erl']},
    {name: 'Go', value: 'go', alias: ['golang']},
    {name: 'GraphQL', value: 'graphql', alias: ['gql']},
    {name: 'Groovy', value: 'groovy', alias: []},
    {name: 'Java', value: 'java', alias: ['jsp']},
    {
        name: 'JavaScript',
        value: 'javascript',
        alias: ['js', 'jsx', 'mjs', 'cjs'],
    },
    {name: 'JSON', value: 'json', alias: []},
    {name: 'Kotlin', value: 'kotlin', alias: ['kt', 'kts']},
    {name: 'Lua', value: 'lua', alias: []},
    {name: 'Makefile', value: 'makefile', alias: ['mk', 'mak', 'make']},
    {name: 'Markdown', value: 'markdown', alias: ['md', 'mkdown', 'mkd']},
    {name: 'Matlab', value: 'matlab', alias: []},
    {
        name: 'Objective-C',
        value: 'objectivec',
        alias: ['mm', 'objc', 'obj-c', 'obj-c++', 'objective-c++'],
    },
    {name: 'PHP', value: 'php', alias: []},
    {name: 'Properties', value: 'properties', alias: []},
    {name: 'Python', value: 'python', alias: ['py', 'gyp', 'ipython']},
    {
        name: 'Ruby',
        value: 'ruby',
        alias: ['rb', 'gemspec', 'podspec', 'thor', 'irb'],
    },
    {name: 'Rust', value: 'rust', alias: ['rs']},
    {name: 'Scala', value: 'scala', alias: []},
    {name: 'SCSS', value: 'scss', alias: []},
    {name: 'Shell', value: 'shell', alias: ['console', 'shellsession']},
    {name: 'SQL', value: 'sql', alias: []},
    {name: 'Swift', value: 'swift', alias: []},
    {name: 'TypeScript', value: 'typescript', alias: ['ts', 'tsx']},
    {name: 'WebAssembly', value: 'wasm', alias: []},
    {
        name: 'HTML, XML',
        value: 'xml',
        alias: [
            'html',
            'xhtml',
            'rss',
            'atom',
            'xjb',
            'xsd',
            'xsl',
            'plist',
            'wsf',
            'svg',
        ],
    },
    {name: 'YAML', value: 'yaml', alias: ['yml']},
] as LanguageItem[];


export const getLanguageByValueOrAlias = (
    valueOrAlias: string
): LanguageItem | null => {
    if (!valueOrAlias) {
        return null;
    }
    const v = valueOrAlias.toLocaleLowerCase();
    const language = languages.find(
        (language) => language.value === v || (language.alias && language.alias.includes(v))
    );
    return language!;
};

export const getLanguageByValue = (value: string): LanguageItem | null => {
    if (!value) {
        return null;
    }
    return languages.find((language) => language.value === value)!;
};

export function getSelectedLineRange(
    selection: Selection,
    codeBlockNode: Node
) {
    const {$from, from, to} = selection;
    const text = codeBlockNode.textContent || '';
    const lines = text.split('\n');

    const lineLastIndexMap = lines.reduce((acc, line, index) => {
        acc[index] = (acc[index - 1] || 0) + line.length + (index === 0 ? 0 : 1);
        return acc;
    }, {} as { [key: number]: number });

    const selectedTextStart = $from.parentOffset;
    const selectedTextEnd = $from.parentOffset + to - from;
    const lineKeys = Object.keys(lineLastIndexMap) as unknown as number[];
    const selectedLineStart: number | undefined = lineKeys.find(
        (index) => lineLastIndexMap[index] >= selectedTextStart
    );
    const selectedLineEnd: number | undefined = lineKeys.find(
        (index) => lineLastIndexMap[index] >= selectedTextEnd
    );
    return {
        start: selectedLineStart,
        end: selectedLineEnd,
    };
}


declare module '@tiptap/core' {
    interface Commands<ReturnType> {
        CodeBlockExt: {
            /**
             * add comments
             */
            addCodeComments: (node: Node, pos: number) => ReturnType

            /**
             * add explain
             */
            addCodeExplain: (node: Node, pos: number) => ReturnType
        }
    }
}


export const backtickInputRegex = /^[`·]{3}([a-z]+)?[\s\n]$/;
export const tildeInputRegex = /^[~～]{3}([a-z]+)?[\s\n]$/;

export interface MyCodeBlockLowlightOptions extends CodeBlockLowlightOptions {
    lowlight: any,
    defaultLanguage: string | null | undefined,
    languages: LanguageItem[],
    codeCommentsAi?: null | {
        model: string,
        prompt: string,
    },
    codeExplainAi?: null | {
        model: string,
        prompt: string,
    }
}

export const CodeBlockExt = CodeBlockLowlight.extend<MyCodeBlockLowlightOptions>({
    addOptions() {
        return {
            ...this.parent?.(),
            lowlight: {},
            defaultLanguage: null,
            languages: [],
        }
    },


    addCommands() {
        return {
            ...this.parent?.(),

            addCodeComments: (node, pos) => ({editor}) => {
                const {view: {dispatch}, state: {tr}} = editor;
                dispatch(tr.setSelection(NodeSelection.create(editor.state.doc, pos)).deleteSelection())

                const aiModel = AiModelManager.get(this.options.codeCommentsAi!.model);
                aiModel.chat(node.textContent, this.options.codeCommentsAi!.prompt, new DefaultAiMessageListener(editor, {
                    markdownParseEnable: true,
                    useMarkdownTextOnly: true,
                }))
                return true;
            },


            addCodeExplain: (node, pos) => ({editor}) => {
                const {view: {dispatch}, state: {tr}} = editor;

                const nodeSize = editor.state.doc.nodeSize;

                //there is no content after the node
                if (nodeSize <= pos + node.nodeSize + 2) {
                    editor.commands.insertContentAt(pos + node.nodeSize + 1, "<p></p>")
                    dispatch(tr.setSelection(TextSelection.create(editor.state.doc, nodeSize - 2)))
                } else {
                    dispatch(tr.setSelection(TextSelection.create(editor.state.doc, pos + node.nodeSize + 1)))
                }

                const aiModel = AiModelManager.get(this.options.codeExplainAi!.model);
                aiModel?.chat(node.textContent, this.options.codeExplainAi!.prompt, new DefaultAiMessageListener(editor));
                return true;
            },


            toggleCodeBlock:
                (attributes) =>
                    ({commands, editor, chain}) => {
                        const {state} = editor;
                        const {from, to} = state.selection;

                        // merge multi paragraph to codeBlock
                        if (!isActive(state, this.name) && !state.selection.empty) {
                            let isSelectConsecutiveParagraphs = true;
                            const textArr: string[] = [];
                            state.doc.nodesBetween(from, to, (node, pos) => {
                                if (node.isInline) {
                                    return false;
                                }
                                if (node.type.name !== 'paragraph') {
                                    if (pos + 1 <= from && pos + node.nodeSize - 1 >= to) {
                                        return;
                                    } else {
                                        isSelectConsecutiveParagraphs = false;
                                        return false;
                                    }
                                } else {
                                    const selectedText = (node.textContent || '').slice(
                                        pos + 1 > from ? 0 : from - pos - 1,
                                        pos + node.nodeSize - 1 < to
                                            ? node.nodeSize - 1
                                            : to - pos - 1
                                    );
                                    textArr.push(selectedText || '');
                                }
                            });
                            if (isSelectConsecutiveParagraphs && textArr.length > 1) {
                                return chain()
                                    .command(({state, tr}) => {
                                        tr.replaceRangeWith(
                                            from,
                                            to,
                                            this.type.create(
                                                attributes,
                                                state.schema.text(textArr.join('\n'))
                                            )
                                        );
                                        return true;
                                    })
                                    .setTextSelection({
                                        from: from + 2,
                                        to: from + 2,
                                    })
                                    .run();
                            }
                        }
                        return commands.toggleNode(this.name, 'paragraph', attributes);
                    },
        };
    },

    addKeyboardShortcuts() {
        return {
            ...this.parent?.(),
            Tab: ({editor}) => {
                const {state, view} = editor;
                if (!isActive(state, this.name)) {
                    return false;
                }
                const {selection, tr} = state;
                const tab = '  ';
                if (selection.empty) {
                    view.dispatch(tr.insertText(tab));
                } else {
                    const {$from, from, to} = selection;
                    const node = $from.node(); // code block node
                    if (node.type !== this.type) {
                        return false;
                    }

                    const {start: selectedLineStart, end: selectedLineEnd} =
                        getSelectedLineRange(selection, node);

                    //replace tab string
                    if (selectedLineStart === undefined || selectedLineEnd === undefined) {
                        view.dispatch(tr.replaceSelectionWith(state.schema.text(tab)));
                        return true;
                    }

                    const text = node.textContent || '';
                    const lines = text.split('\n');
                    const newLines = lines.map((line, index) => {
                        if (
                            index >= selectedLineStart &&
                            index <= selectedLineEnd &&
                            line
                        ) {
                            return tab + line;
                        }
                        return line;
                    });
                    const codeBlockTextNode = $from.node(1);
                    const codeBlockTextNodeStart = $from.start(1);
                    tr.replaceWith(
                        codeBlockTextNodeStart,
                        codeBlockTextNodeStart + codeBlockTextNode.nodeSize - 2,
                        state.schema.text(newLines.join('\n'))
                    );
                    tr.setSelection(
                        TextSelection.between(
                            tr.doc.resolve(from + tab.length),
                            tr.doc.resolve(
                                to + (selectedLineEnd - selectedLineStart + 1) * tab.length
                            )
                        )
                    );
                    view.dispatch(tr);
                }
                return true;
            },
            'Shift-Tab': ({editor}) => {
                const {state, view} = editor;
                if (!isActive(state, this.name)) {
                    return false;
                }
                const {selection, tr} = state;
                const {$from, from, to} = selection;
                const node = $from.node(); // code block node
                if (node.type !== this.type) {
                    return false;
                }

                const {start: selectedLineStart, end: selectedLineEnd} =
                    getSelectedLineRange(selection, node);

                if (selectedLineStart === undefined || selectedLineEnd === undefined) {
                    return false;
                }

                const text = node.textContent || '';
                const lines = text.split('\n');
                let newSelectionFrom = from;
                let newSelectionTo = to;
                const newLines = lines.map((line, index) => {
                    if (
                        index >= selectedLineStart &&
                        index <= selectedLineEnd &&
                        line
                    ) {
                        for (let i = 0; i < 2; i++) {
                            if (line.startsWith(' ')) {
                                line = line.slice(1);
                                if (index == selectedLineStart) {
                                    newSelectionFrom--;
                                }
                                newSelectionTo--;
                            }
                        }
                    }
                    return line;
                });
                const codeBlockTextNode = $from.node(1);
                const codeBlockTextNodeStart = $from.start(1);
                tr.replaceWith(
                    codeBlockTextNodeStart,
                    codeBlockTextNodeStart + codeBlockTextNode.nodeSize - 2,
                    state.schema.text(newLines.join('\n'))
                );
                tr.setSelection(
                    TextSelection.between(
                        tr.doc.resolve(newSelectionFrom),
                        tr.doc.resolve(newSelectionTo),
                    )
                );
                view.dispatch(tr);
                return true;
            },
        };
    },

    addInputRules() {
        return [
            textblockTypeInputRule({
                find: backtickInputRegex,
                type: this.type,
                getAttributes: (match) => ({
                    language:
                        getLanguageByValueOrAlias(match[1])?.value ||
                        this.options.defaultLanguage,
                })
            }),
            textblockTypeInputRule({
                find: tildeInputRegex,
                type: this.type,
                getAttributes: (match) => ({
                    language:
                        getLanguageByValueOrAlias(match[1])?.value ||
                        this.options.defaultLanguage,
                })
            }),
        ];
    },

    addNodeView() {
        return (props) => {
            const container = document.createElement('div')
            container.classList.add("aie-codeblock-wrapper")
            let codeBlock = props.node; // 当前视图对应的代码块
            const initiallyEditable = props.editor.isEditable; // 既有 AI 入口的创建条件
            container.innerHTML = `
                <div class="aie-codeblock-tools" contenteditable="false">
                    ${initiallyEditable && this.options.codeCommentsAi ? '<div class="aie-codeblock-tools-comments">' + t("codeblock-ai-auto-comment") + '</div>' : ''}
                    ${initiallyEditable && this.options.codeExplainAi ? '<div class="aie-codeblock-tools-explain">' + t("codeblock-ai-code-explain") + '</div>' : ''}
                    <div class="aie-codeblock-tools-lang" contenteditable="false"><span></span><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 16L6 10H18L12 16Z"></path></svg></div>
                </div>
                <pre class="hljs"><code></code></pre>
                `;

            const contentDOM = container.querySelector('code')!; // 由编辑器管理的代码正文
            const languageControl = container.querySelector<HTMLDivElement>('.aie-codeblock-tools-lang')!; // 语言选择入口
            const languageLabel = languageControl.querySelector('span')!; // 当前语言标签
            const languageArrow = languageControl.querySelector('svg')!; // 语言下拉箭头
            let languageMenu: Instance | undefined; // 当前代码块的语言浮层
            const canChooseLanguage = () => !props.editor.isDestroyed && props.editor.isEditable; // 实时语言修改许可
            const renderLanguage = () => { // 刷新当前语言标签
                languageLabel.textContent = codeBlock.attrs.language || this.options.defaultLanguage || '';
            };

            const createLanguageList = () => { // 创建原语言选项列表
                const list = document.createElement('div'); // 语言列表容器
                list.classList.add('aie-codeblock-langs');
                for (const lang of this.options.languages) { // 可选语言配置
                    const option = document.createElement('div'); // 单个语言选项
                    option.className = 'aie-codeblock-langs-item';
                    option.dataset.item = lang.value;
                    option.textContent = lang.name;
                    list.append(option);
                }
                list.addEventListener('click', (event) => { // 语言选项点击
                    if (!canChooseLanguage() || !languageMenu?.state.isVisible) return;
                    const item = (event.target as HTMLElement).closest('.aie-codeblock-langs-item'); // 点击的语言选项
                    const language = item?.getAttribute('data-item'); // 所选语言
                    const position = props.getPos(); // 当前代码块在正文中的位置
                    if (!language || typeof position !== 'number') return;
                    const {state, view} = props.editor; // 最新编辑器状态与视图
                    if (state.doc.nodeAt(position) !== codeBlock) return;
                    if (codeBlock.attrs.language !== language) {
                        view.dispatch(state.tr.setNodeMarkup(position, undefined, {...codeBlock.attrs, language}));
                    }
                    languageMenu.hide();
                });
                return list;
            };

            // KAM_COLLAB_CODEBLOCK_LANGUAGE：同一代码块视图随编辑状态启停语言选择，不重建代码正文。
            let languageEnabled: boolean | undefined; // 已应用到入口的编辑状态
            const refreshLanguageControl = () => { // 同步语言入口及浮层的可用性
                const editable = canChooseLanguage(); // 当前语言入口可用状态
                if (languageEnabled === editable) return;
                languageEnabled = editable;
                languageArrow.style.display = editable ? '' : 'none';
                languageControl.style.marginRight = editable ? '' : '10px';
                if (!editable) {
                    languageMenu?.disable();
                } else if (languageMenu) {
                    languageMenu.enable();
                } else {
                    languageMenu = tippy(languageControl, {
                        content: createLanguageList(),
                        appendTo: props.editor.options.element,
                        placement: 'bottom-end',
                        trigger: 'click',
                        interactive: true,
                        arrow: false,
                        aria: {content: null, expanded: false},
                        onShow: () => canChooseLanguage() ? undefined : false,
                    });
                }
            };
            renderLanguage();
            refreshLanguageControl();
            props.editor.on('update', refreshLanguageControl);

            container.querySelector(".aie-codeblock-tools-comments")
                ?.addEventListener("click", (e: any) => {
                    const coordinates = props.editor.view.posAtCoords({left: e.clientX, top: e.clientY})
                    const codeBlock = props.editor.state.doc.resolve(coordinates!.pos).parent;
                    props.editor.chain().addCodeComments(codeBlock, coordinates!.pos);
                });

            container.querySelector(".aie-codeblock-tools-explain")
                ?.addEventListener("click", (e: any) => {
                    const coordinates = props.editor.view.posAtCoords({left: e.clientX, top: e.clientY})
                    const codeBlock = props.editor.state.doc.resolve(coordinates!.pos).parent;
                    props.editor.chain().addCodeExplain(codeBlock, coordinates!.pos);
                });

            return {
                dom: container,
                contentDOM,
                update: (nextBlock) => { // 接收本地或远端更新后的代码块
                    if (nextBlock.type !== codeBlock.type) return false;
                    if (nextBlock.attrs.language !== codeBlock.attrs.language) {
                        codeBlock = nextBlock;
                        renderLanguage();
                    } else {
                        codeBlock = nextBlock;
                    }
                    return true;
                },
                ignoreMutation: (mutation) => mutation.type !== 'selection' && !contentDOM.contains(mutation.target), // 工具栏变化不解析为正文
                destroy: () => {
                    props.editor.off('update', refreshLanguageControl);
                    languageMenu?.destroy();
                },
            }
        }
    },


})
