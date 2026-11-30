import {Table, type TableOptions} from '@tiptap/extension-table';
import {columnResizing, columnResizingPluginKey, ResizeState, updateColumnsOnResize} from '@tiptap/pm/tables';
import type {EditorView} from '@tiptap/pm/view';

// KAM_COLLAB_TABLE_RESIZE：协作表格扩展，只有允许动态切换编辑状态的实例才预装列宽插件。
export const EditableTable = Table.extend<TableOptions & {dynamicEditable: boolean}>({
    addProseMirrorPlugins() {
        const plugins = this.parent?.() ?? [];
        if (!this.options.dynamicEditable || !this.options.resizable) return plugins;

        const {handleWidth, cellMinWidth, View, lastColumnResizable} = this.options;
        const original = plugins.find(plugin => plugin.spec.key === columnResizingPluginKey);
        const resize = original ?? columnResizing({handleWidth, cellMinWidth, defaultCellMinWidth: cellMinWidth, View, lastColumnResizable});
        const state = resize.spec.state!;
        const applyResizeState = state.apply;
        state.apply = (tr, previous: ResizeState, oldState, newState) => {
            const next = applyResizeState(tr, previous, oldState, newState);
            // 拖动目标被远端替换或删除时，原生鼠标回调不能再使用失效位置。
            return next.activeHandle < 0 && next.dragging ? new ResizeState(-1, false) : next;
        };
        return original ? plugins : [resize, ...plugins];
    },
});

// 清除列宽交互：撤权时按当前文档恢复预览，只提交插件状态，不改写正文。
export function clearTableResizeHandle(view: EditorView) {
    const resize = columnResizingPluginKey.getState(view.state);
    if (!resize || resize.activeHandle < 0) return;

    if (resize.dragging) {
        const cell = view.state.doc.resolve(resize.activeHandle);
        const table = view.nodeDOM(cell.pos)?.parentElement?.closest('table');
        const cols = table?.querySelector('colgroup');
        if (table && cols) updateColumnsOnResize(cell.node(-1), cols, table, Table.options.cellMinWidth);
    }
    view.dispatch(view.state.tr.setMeta(columnResizingPluginKey, {setHandle: -1}));
}
