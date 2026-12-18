/**
 * Self-contained TypeScript declaration strings registered into Monaco's
 * typescriptDefaults and javascriptDefaults so React + CSS interview rooms
 * get full type intelligence without importing @types/*.d.ts directly
 * (blocked by TS6137 and package exports maps).
 */

const REACT_INDEX_DTS = `
export = React;
export as namespace React;

declare namespace React {
  type Key = string | number | bigint;
  type ReactText = string | number;
  type ReactChild = ReactElement | ReactText;

  interface ReactElement<
    P = any,
    T extends string | JSXElementConstructor<any> = string | JSXElementConstructor<any>
  > {
    type: T;
    props: P;
    key: string | null;
  }

  type JSXElementConstructor<P> =
    | ((props: P) => ReactNode)
    | (new (props: P) => Component<any, any>);

  interface ReactPortal extends ReactElement {
    children: ReactNode;
  }

  type ReactNode =
    | ReactElement
    | string
    | number
    | bigint
    | Iterable<ReactNode>
    | ReactPortal
    | boolean
    | null
    | undefined;

  type ProviderProps<T> = {
    value: T;
    children?: ReactNode;
  };

  interface Context<T> {
    Provider: ComponentType<ProviderProps<T>>;
    Consumer: ComponentType<{ children: (value: T) => ReactNode }>;
    displayName?: string;
  }

  type PropsWithChildren<P = unknown> = P & { children?: ReactNode };

  interface FunctionComponent<P = {}> {
    (props: P): ReactNode;
    displayName?: string;
  }
  type FC<P = {}> = FunctionComponent<P>;
  type ComponentType<P = {}> = FunctionComponent<P> | ComponentClass<P>;

  interface ComponentClass<P = {}, S = any> {
    new (props: P): Component<P, S>;
    displayName?: string;
  }

  class Component<P = {}, S = {}> {
    readonly props: Readonly<P>;
    state: Readonly<S>;
    constructor(props: P);
    setState<K extends keyof S>(
      state:
        | ((prevState: Readonly<S>, props: Readonly<P>) => Pick<S, K> | S | null)
        | (Pick<S, K> | S | null),
      callback?: () => void
    ): void;
    forceUpdate(callback?: () => void): void;
    render(): ReactNode;
  }

  class PureComponent<P = {}, S = {}> extends Component<P, S> {}

  type ComponentProps<T extends keyof JSX.IntrinsicElements | JSXElementConstructor<any>> =
    T extends JSXElementConstructor<infer P>
      ? P
      : T extends keyof JSX.IntrinsicElements
      ? JSX.IntrinsicElements[T]
      : {};

  interface CSSProperties {
    [key: string]: string | number | undefined;
  }

  interface RefObject<T> {
    current: T;
  }
  interface MutableRefObject<T> {
    current: T;
  }
  type RefCallback<T> = (instance: T | null) => void | (() => void);
  type Ref<T> = RefCallback<T> | RefObject<T | null> | null;

  type SetStateAction<S> = S | ((prevState: S) => S);
  type Dispatch<A> = (value: A) => void;
  type DispatchWithoutAction = () => void;
  type Reducer<S, A> = (prevState: S, action: A) => S;
  type DependencyList = readonly unknown[];
  type EffectCallback = () => void | (() => void);

  function useState<S>(initialState: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  function useState<S = undefined>(): [
    S | undefined,
    Dispatch<SetStateAction<S | undefined>>
  ];
  function useReducer<S, A>(
    reducer: Reducer<S, A>,
    initialState: S
  ): [S, Dispatch<A>];
  function useReducer<S, I, A>(
    reducer: Reducer<S, A>,
    initialArg: I,
    init: (arg: I) => S
  ): [S, Dispatch<A>];
  function useEffect(effect: EffectCallback, deps?: DependencyList): void;
  function useLayoutEffect(effect: EffectCallback, deps?: DependencyList): void;
  function useInsertionEffect(effect: EffectCallback, deps?: DependencyList): void;
  function useRef<T>(initialValue: T): RefObject<T>;
  function useRef<T>(initialValue: T | null): RefObject<T | null>;
  function useRef<T = undefined>(): RefObject<T | undefined>;
  function useMemo<T>(factory: () => T, deps: DependencyList): T;
  function useCallback<T extends Function>(callback: T, deps: DependencyList): T;
  function useContext<T>(context: Context<T>): T;
  function useId(): string;
  function useTransition(): [boolean, (callback: () => void) => void];
  function useDeferredValue<T>(value: T, initialValue?: T): T;
  function useSyncExternalStore<Snapshot>(
    subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => Snapshot,
    getServerSnapshot?: () => Snapshot
  ): Snapshot;
  function useImperativeHandle<T, R extends T>(
    ref: Ref<T> | undefined,
    init: () => R,
    deps?: DependencyList
  ): void;
  function useDebugValue<T>(value: T, format?: (value: T) => any): void;
  function useActionState<State, Payload>(
    action: (state: Awaited<State>, payload: Payload) => State | Promise<State>,
    initialState: Awaited<State>,
    permalink?: string
  ): [state: Awaited<State>, dispatch: (payload: Payload) => void, isPending: boolean];
  function useOptimistic<State, Action = State>(
    passthrough: State,
    reducer?: (state: State, action: Action) => State
  ): [State, (action: Action) => void];
  function use<T>(usable: PromiseLike<T> | Context<T>): T;

  const Fragment: ComponentType<{ children?: ReactNode; key?: Key | null }>;
  const StrictMode: ComponentType<{ children?: ReactNode }>;
  const Suspense: ComponentType<{ fallback?: ReactNode; children?: ReactNode }>;

  function memo<P extends object>(
    Component: FunctionComponent<P>,
    propsAreEqual?: (prevProps: Readonly<P>, nextProps: Readonly<P>) => boolean
  ): FunctionComponent<P>;
  function forwardRef<T, P = {}>(
    render: (props: P, ref: Ref<T>) => ReactNode
  ): ComponentType<P & { ref?: Ref<T> }>;
  function lazy<T extends ComponentType<any>>(
    load: () => Promise<{ default: T }>
  ): T;
  function createContext<T>(defaultValue: T): Context<T>;
  function createElement<P extends {}>(
    type: string | JSXElementConstructor<P>,
    props?: (P & { key?: Key | null }) | null,
    ...children: ReactNode[]
  ): ReactElement<P>;
  function cloneElement<P>(
    element: ReactElement<P>,
    props?: Partial<P> & { key?: Key | null },
    ...children: ReactNode[]
  ): ReactElement<P>;
  function isValidElement<P = {}>(object: unknown): object is ReactElement<P>;
  function startTransition(scope: () => void): void;

  const Children: {
    map<T, C>(
      children: C | readonly C[],
      fn: (child: C, index: number) => T
    ): T[];
    forEach<C>(
      children: C | readonly C[],
      fn: (child: C, index: number) => void
    ): void;
    count(children: ReactNode): number;
    toArray(children: ReactNode): ReactChild[];
    only<C>(children: C): C;
  };

  interface BaseSyntheticEvent<E = object, C = any, T = any> {
    nativeEvent: E;
    currentTarget: C;
    target: T;
    bubbles: boolean;
    cancelable: boolean;
    defaultPrevented: boolean;
    eventPhase: number;
    isTrusted: boolean;
    preventDefault(): void;
    isDefaultPrevented(): boolean;
    stopPropagation(): void;
    isPropagationStopped(): boolean;
    persist(): void;
    timeStamp: number;
    type: string;
  }

  interface SyntheticEvent<T = Element, E = Event> extends BaseSyntheticEvent<E, EventTarget & T, EventTarget> {}
  interface ChangeEvent<T = Element> extends SyntheticEvent<T> {
    target: EventTarget & T;
  }
  interface FormEvent<T = Element> extends SyntheticEvent<T> {}
  interface MouseEvent<T = Element, E = globalThis.MouseEvent> extends SyntheticEvent<T, E> {
    altKey: boolean;
    button: number;
    buttons: number;
    clientX: number;
    clientY: number;
    ctrlKey: boolean;
    metaKey: boolean;
    pageX: number;
    pageY: number;
    shiftKey: boolean;
  }
  interface KeyboardEvent<T = Element> extends SyntheticEvent<T, globalThis.KeyboardEvent> {
    altKey: boolean;
    code: string;
    ctrlKey: boolean;
    key: string;
    metaKey: boolean;
    repeat: boolean;
    shiftKey: boolean;
  }
  interface FocusEvent<T = Element> extends SyntheticEvent<T, globalThis.FocusEvent> {
    relatedTarget: EventTarget | null;
  }
  interface PointerEvent<T = Element> extends MouseEvent<T, globalThis.PointerEvent> {
    pointerId: number;
    pointerType: string;
  }

  type EventHandler<E extends SyntheticEvent<any>> = {
    bivarianceHack(event: E): void;
  }["bivarianceHack"];

  type ChangeEventHandler<T = Element> = EventHandler<ChangeEvent<T>>;
  type FormEventHandler<T = Element> = EventHandler<FormEvent<T>>;
  type MouseEventHandler<T = Element> = EventHandler<MouseEvent<T>>;
  type KeyboardEventHandler<T = Element> = EventHandler<KeyboardEvent<T>>;
  type FocusEventHandler<T = Element> = EventHandler<FocusEvent<T>>;
  type PointerEventHandler<T = Element> = EventHandler<PointerEvent<T>>;

  interface HTMLAttributes<T> {
    children?: ReactNode;
    className?: string;
    id?: string;
    style?: CSSProperties;
    title?: string;
    tabIndex?: number;
    role?: string;
    hidden?: boolean;
    draggable?: boolean;
    contentEditable?: boolean | "inherit" | "plaintext-only";
    suppressContentEditableWarning?: boolean;
    onClick?: MouseEventHandler<T>;
    onDoubleClick?: MouseEventHandler<T>;
    onMouseEnter?: MouseEventHandler<T>;
    onMouseLeave?: MouseEventHandler<T>;
    onMouseDown?: MouseEventHandler<T>;
    onMouseUp?: MouseEventHandler<T>;
    onChange?: ChangeEventHandler<T>;
    onInput?: FormEventHandler<T>;
    onSubmit?: FormEventHandler<T>;
    onKeyDown?: KeyboardEventHandler<T>;
    onKeyUp?: KeyboardEventHandler<T>;
    onFocus?: FocusEventHandler<T>;
    onBlur?: FocusEventHandler<T>;
    onPointerDown?: PointerEventHandler<T>;
    onPointerUp?: PointerEventHandler<T>;
    [dataOrAria: \`data-\${string}\`]: string | number | boolean | undefined;
    [aria: \`aria-\${string}\`]: string | number | boolean | undefined;
  }

  interface ButtonHTMLAttributes<T> extends HTMLAttributes<T> {
    disabled?: boolean;
    type?: "submit" | "reset" | "button";
    name?: string;
    value?: string | readonly string[] | number;
  }

  interface InputHTMLAttributes<T> extends HTMLAttributes<T> {
    accept?: string;
    autoComplete?: string;
    autoFocus?: boolean;
    checked?: boolean;
    defaultChecked?: boolean;
    defaultValue?: string | number | readonly string[];
    disabled?: boolean;
    max?: number | string;
    maxLength?: number;
    min?: number | string;
    minLength?: number;
    multiple?: boolean;
    name?: string;
    pattern?: string;
    placeholder?: string;
    readOnly?: boolean;
    required?: boolean;
    step?: number | string;
    type?: string;
    value?: string | readonly string[] | number;
  }

  interface TextareaHTMLAttributes<T> extends HTMLAttributes<T> {
    autoFocus?: boolean;
    cols?: number;
    defaultValue?: string | number | readonly string[];
    disabled?: boolean;
    maxLength?: number;
    name?: string;
    placeholder?: string;
    readOnly?: boolean;
    required?: boolean;
    rows?: number;
    value?: string | readonly string[] | number;
  }

  interface SelectHTMLAttributes<T> extends HTMLAttributes<T> {
    defaultValue?: string | number | readonly string[];
    disabled?: boolean;
    multiple?: boolean;
    name?: string;
    required?: boolean;
    value?: string | readonly string[] | number;
  }

  interface OptionHTMLAttributes<T> extends HTMLAttributes<T> {
    disabled?: boolean;
    label?: string;
    selected?: boolean;
    value?: string | readonly string[] | number;
  }

  interface FormHTMLAttributes<T> extends HTMLAttributes<T> {
    action?: string;
    method?: string;
    noValidate?: boolean;
  }

  interface LabelHTMLAttributes<T> extends HTMLAttributes<T> {
    htmlFor?: string;
  }

  interface AnchorHTMLAttributes<T> extends HTMLAttributes<T> {
    download?: unknown;
    href?: string;
    rel?: string;
    target?: string;
  }

  interface ImgHTMLAttributes<T> extends HTMLAttributes<T> {
    alt?: string;
    height?: number | string;
    loading?: "eager" | "lazy";
    src?: string;
    width?: number | string;
  }

  interface SVGAttributes<T> extends HTMLAttributes<T> {
    d?: string;
    fill?: string;
    stroke?: string;
    strokeWidth?: number | string;
    viewBox?: string;
    width?: number | string;
    height?: number | string;
    cx?: number | string;
    cy?: number | string;
    r?: number | string;
    x?: number | string;
    y?: number | string;
    xmlns?: string;
  }

  type DetailedHTMLProps<E extends HTMLAttributes<T>, T> = E & {
    key?: Key | null;
    ref?: Ref<T>;
  };

  export namespace JSX {
    type ElementType = string | JSXElementConstructor<any>;
    interface Element extends ReactElement<any, any> {}
    interface ElementChildrenAttribute {
      children: {};
    }
    interface IntrinsicAttributes {
      key?: Key | null;
    }
    interface IntrinsicClassAttributes<T> {
      ref?: Ref<T>;
    }
    interface IntrinsicElements {
      a: DetailedHTMLProps<AnchorHTMLAttributes<HTMLAnchorElement>, HTMLAnchorElement>;
      article: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      aside: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      b: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      blockquote: DetailedHTMLProps<HTMLAttributes<HTMLQuoteElement>, HTMLQuoteElement>;
      br: DetailedHTMLProps<HTMLAttributes<HTMLBRElement>, HTMLBRElement>;
      button: DetailedHTMLProps<ButtonHTMLAttributes<HTMLButtonElement>, HTMLButtonElement>;
      canvas: DetailedHTMLProps<HTMLAttributes<HTMLCanvasElement> & { width?: number | string; height?: number | string }, HTMLCanvasElement>;
      code: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      div: DetailedHTMLProps<HTMLAttributes<HTMLDivElement>, HTMLDivElement>;
      em: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      footer: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      form: DetailedHTMLProps<FormHTMLAttributes<HTMLFormElement>, HTMLFormElement>;
      h1: DetailedHTMLProps<HTMLAttributes<HTMLHeadingElement>, HTMLHeadingElement>;
      h2: DetailedHTMLProps<HTMLAttributes<HTMLHeadingElement>, HTMLHeadingElement>;
      h3: DetailedHTMLProps<HTMLAttributes<HTMLHeadingElement>, HTMLHeadingElement>;
      h4: DetailedHTMLProps<HTMLAttributes<HTMLHeadingElement>, HTMLHeadingElement>;
      h5: DetailedHTMLProps<HTMLAttributes<HTMLHeadingElement>, HTMLHeadingElement>;
      h6: DetailedHTMLProps<HTMLAttributes<HTMLHeadingElement>, HTMLHeadingElement>;
      header: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      hr: DetailedHTMLProps<HTMLAttributes<HTMLHRElement>, HTMLHRElement>;
      i: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      img: DetailedHTMLProps<ImgHTMLAttributes<HTMLImageElement>, HTMLImageElement>;
      input: DetailedHTMLProps<InputHTMLAttributes<HTMLInputElement>, HTMLInputElement>;
      label: DetailedHTMLProps<LabelHTMLAttributes<HTMLLabelElement>, HTMLLabelElement>;
      li: DetailedHTMLProps<HTMLAttributes<HTMLLIElement>, HTMLLIElement>;
      main: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      nav: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      ol: DetailedHTMLProps<HTMLAttributes<HTMLOListElement>, HTMLOListElement>;
      option: DetailedHTMLProps<OptionHTMLAttributes<HTMLOptionElement>, HTMLOptionElement>;
      p: DetailedHTMLProps<HTMLAttributes<HTMLParagraphElement>, HTMLParagraphElement>;
      pre: DetailedHTMLProps<HTMLAttributes<HTMLPreElement>, HTMLPreElement>;
      section: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      select: DetailedHTMLProps<SelectHTMLAttributes<HTMLSelectElement>, HTMLSelectElement>;
      small: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      span: DetailedHTMLProps<HTMLAttributes<HTMLSpanElement>, HTMLSpanElement>;
      strong: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
      table: DetailedHTMLProps<HTMLAttributes<HTMLTableElement>, HTMLTableElement>;
      tbody: DetailedHTMLProps<HTMLAttributes<HTMLTableSectionElement>, HTMLTableSectionElement>;
      td: DetailedHTMLProps<HTMLAttributes<HTMLTableCellElement>, HTMLTableCellElement>;
      textarea: DetailedHTMLProps<TextareaHTMLAttributes<HTMLTextAreaElement>, HTMLTextAreaElement>;
      th: DetailedHTMLProps<HTMLAttributes<HTMLTableCellElement>, HTMLTableCellElement>;
      thead: DetailedHTMLProps<HTMLAttributes<HTMLTableSectionElement>, HTMLTableSectionElement>;
      tr: DetailedHTMLProps<HTMLAttributes<HTMLTableRowElement>, HTMLTableRowElement>;
      ul: DetailedHTMLProps<HTMLAttributes<HTMLUListElement>, HTMLUListElement>;
      svg: SVGAttributes<SVGSVGElement> & { key?: Key | null };
      path: SVGAttributes<SVGPathElement> & { key?: Key | null };
      circle: SVGAttributes<SVGCircleElement> & { key?: Key | null };
      rect: SVGAttributes<SVGRectElement> & { key?: Key | null };
      line: SVGAttributes<SVGLineElement> & { key?: Key | null };
      [elemName: string]: any;
    }
  }
}
`;

const REACT_JSX_RUNTIME_DTS = `
import * as React from "./index";
export { Fragment, JSX } from "./index";

export function jsx(
  type: React.JSX.ElementType,
  props: unknown,
  key?: React.Key
): React.ReactElement;

export function jsxs(
  type: React.JSX.ElementType,
  props: unknown,
  key?: React.Key
): React.ReactElement;
`;

const REACT_JSX_DEV_RUNTIME_DTS = `
import * as React from "./index";
export { Fragment, JSX } from "./index";

export function jsxDEV(
  type: React.JSX.ElementType,
  props: unknown,
  key?: React.Key,
  isStatic?: boolean,
  source?: unknown,
  self?: unknown
): React.ReactElement;
`;

const REACT_DOM_INDEX_DTS = `
import { ReactNode, ReactPortal } from "react";

export const version: string;
export function createPortal(
  children: ReactNode,
  container: Element | DocumentFragment,
  key?: string | null
): ReactPortal;
export function flushSync<R>(fn: () => R): R;
`;

const REACT_DOM_CLIENT_DTS = `
import { ReactNode } from "react";

export interface Root {
  render(children: ReactNode): void;
  unmount(): void;
}

export function createRoot(
  container: Element | DocumentFragment
): Root;

export function hydrateRoot(
  container: Element | Document,
  initialChildren: ReactNode
): Root;
`;

const WORKSPACE_AMBIENT_DTS = `
declare module "*.css";
declare module "*.module.css";
declare module "*.svg";
declare module "*.png";
`;

export const REACT_MONACO_EXTRA_LIBS: ReadonlyArray<{
  content: string;
  filePath: string;
}> = [
  {
    content: REACT_INDEX_DTS,
    filePath: "file:///node_modules/@types/react/index.d.ts",
  },
  {
    content: REACT_JSX_RUNTIME_DTS,
    filePath: "file:///node_modules/@types/react/jsx-runtime.d.ts",
  },
  {
    content: REACT_JSX_DEV_RUNTIME_DTS,
    filePath: "file:///node_modules/@types/react/jsx-dev-runtime.d.ts",
  },
  {
    content: REACT_DOM_INDEX_DTS,
    filePath: "file:///node_modules/@types/react-dom/index.d.ts",
  },
  {
    content: REACT_DOM_CLIENT_DTS,
    filePath: "file:///node_modules/@types/react-dom/client.d.ts",
  },
  {
    content: WORKSPACE_AMBIENT_DTS,
    filePath: "file:///workspace/ambient.d.ts",
  },
];
