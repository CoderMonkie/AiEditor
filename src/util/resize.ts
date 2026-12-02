import type {NodeViewRendererProps} from "@tiptap/core";

export const resize = (container: HTMLDivElement
    , root: HTMLElement
    , updateAttrs: (data: any) => void) => {

    const imgRef = container.querySelector(".resize-obj") as HTMLElement,
        minWidth = 10;

    let startX: number, imageWidth: number, startPosition: string,maxWidth:number;


    const onMousedown = (e: any) => {
        e.preventDefault();

        root.addEventListener('mousemove', onMousemove);
        root.addEventListener('mouseup', onMouseup);
        root.addEventListener('mouseleave', onMouseup);

        startX = e.clientX;
        imageWidth = Number(imgRef.getAttribute("data-with")) || imgRef.clientWidth;
        startPosition = e.target.getAttribute("data-position");
        maxWidth = (root.clientWidth - 100);
    };


    const onMousemove = (event: MouseEvent) => {

        const distanceX = event.clientX - startX;
        if (distanceX == 0) return;

        const zoomIn = startPosition === "right" ? distanceX > 0 : distanceX < 0;

        let newWidth = imageWidth + Math.abs(distanceX) * (zoomIn ? 1 : -1);

        if (newWidth >= maxWidth) {
            newWidth = maxWidth;
        }
        if (newWidth < minWidth) {
            newWidth = minWidth;
        }

        //及时修改 image 节点宽度，再拖动结束后再通知渲染视图
        imgRef.style.width = `${newWidth}px`;
        imgRef.setAttribute("data-width", newWidth.toString())

        imgRef.parentElement!.removeAttribute("style")
    }


    const onMouseup = () => {
        root.removeEventListener('mousemove', onMousemove);
        root.removeEventListener('mouseup', onMouseup);
        root.removeEventListener('mouseleave', onMouseup);

        const attrs = {width: Number(imgRef.getAttribute("data-width"))};
        updateAttrs(attrs)
    };


    for (let child of container.querySelector(".aie-resize")!.children) {
        child.addEventListener("mousedown", onMousedown)
    }
}

// KAM_COLLAB_IMAGE_RESIZE：图片交互刷新表，按编辑器隔离；视频继续使用原 resize（媒体缩放）。
const imageResizeViews = new WeakMap<NodeViewRendererProps['editor'], Set<() => void>>();

// refreshImageResizeViews（刷新图片缩放权限）：视图更新也覆盖没有文档事务的只读切换。
export function refreshImageResizeViews(editor: NodeViewRendererProps['editor']) {
    imageResizeViews.get(editor)?.forEach(refresh => refresh());
}

// bindImageResize（绑定原图片视图的缩放）：复用传入的图片和手柄，不创建第二套 DOM。
export function bindImageResize(
    props: NodeViewRendererProps, // 图片视图上下文
    wrapper: HTMLDivElement, // 图片布局外框
    image: HTMLImageElement, // 已渲染的图片
    handles: HTMLDivElement, // 四角缩放控制层
    renderImage: (node: NodeViewRendererProps['node']) => void, // 刷新原图片外观
    canResize: () => boolean, // 会话缩放许可
    onResize?: () => void, // 图片尺寸提交回调
) {
    const {editor} = props; // 当前编辑器
    const root = editor.view.dom; // 编辑器鼠标事件根节点
    const ownerWindow = root.ownerDocument.defaultView; // 当前页面窗口
    const corners = handles.querySelectorAll<HTMLDivElement>('[data-position]'); // 四角手柄
    let node = props.node; // 当前图片文档节点
    let destroyed = false; // 节点销毁标记
    let drag: {x: number, width: number, right: boolean, next: number | null} | null = null; // 本次缩放预览
    const allowed = () => !destroyed && !editor.isDestroyed && editor.isEditable && canResize(); // 当前缩放准入判断
    const currentPosition = () => { // 获取仍指向本图的位置
        const position = props.getPos(); // 图片当前文档位置
        return typeof position === 'number' && editor.state.doc.nodeAt(position) === node ? position : undefined;
    };
    function cleanup() { // 释放一次拖动的临时监听
        root.removeEventListener('mousemove', move);
        root.removeEventListener('mouseup', finish);
        root.removeEventListener('mouseleave', finish);
        ownerWindow?.removeEventListener('blur', cancel);
        drag = null;
    }
    function cancel() { // 撤销未提交的尺寸预览
        cleanup();
        renderImage(node);
    }
    function refresh() { // 刷新手柄并即时处理撤权
        const editable = allowed(); // 当前图片手柄可用状态
        handles.style.display = editable ? '' : 'none';
        if (drag && (!editable || currentPosition() === undefined)) cancel();
    }
    function start(event: MouseEvent) { // 开始当前图片缩放
        if (!allowed() || currentPosition() === undefined || event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        drag = {x: event.clientX, width: image.clientWidth,
            right: (event.currentTarget as HTMLElement).dataset.position === 'right', next: null};
        root.addEventListener('mousemove', move);
        root.addEventListener('mouseup', finish);
        root.addEventListener('mouseleave', finish);
        ownerWindow?.addEventListener('blur', cancel);
    }
    function move(event: MouseEvent) { // 更新临时图片宽度
        if (!drag) return;
        if (!allowed() || currentPosition() === undefined) return cancel();
        if (event.buttons === 0) return cancel();
        drag.next = Math.max(10, Math.min(Math.max(10, root.clientWidth - 100),
            drag.width + (event.clientX - drag.x) * (drag.right ? 1 : -1)));
        wrapper.style.width = '';
        image.style.width = `${drag.next}px`;
    }
    function finish() { // 提交当前图片尺寸；无移动不写文档
        if (!drag) return;
        if (!allowed()) return cancel();
        const position = currentPosition(); // 提交目标的位置
        const width = drag.next; // 拟提交的图片宽度
        if (position === undefined) return cancel();
        cleanup();
        renderImage(node);
        if (width !== null) {
            editor.view.dispatch(editor.state.tr.setNodeMarkup(position, undefined, {...node.attrs, width}));
            onResize?.();
        }
    }
    const views = imageResizeViews.get(editor) ?? new Set<() => void>(); // 本编辑器的图片刷新集合
    imageResizeViews.set(editor, views);
    views.add(refresh);
    corners.forEach(handle => handle.addEventListener('mousedown', start));
    refresh();
    return {
        stopEvent: (event: Event) => handles.contains(event.target as Node), // 手柄事件留在缩放交互内
        ignoreMutation: () => true, // 预览样式不回写正文
        update(next: NodeViewRendererProps['node']) { // 接收远端属性或节点替换，取消旧尺寸预览
            if (next.type !== node.type) return false;
            if (next !== node) {
                cleanup();
                node = next;
                renderImage(node);
            }
            refresh();
            return true;
        },
        destroy() { // 释放图片节点全部监听与刷新引用
            destroyed = true;
            cleanup();
            views.delete(refresh);
            corners.forEach(handle => handle.removeEventListener('mousedown', start));
        },
    };
}
