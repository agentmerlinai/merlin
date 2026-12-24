import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Badge, Icon, Surface } from '@merlin/ui';

type TaskState = 'open' | 'done';
type Task = { id: string; title: string; state: TaskState };
type View = 'board' | 'detail';

const INITIAL_TASKS: readonly Task[] = [
  { id: 'lorem', title: 'Lorem ipsum dolor', state: 'open' },
  { id: 'sit', title: 'Sit amet consectetur', state: 'open' },
  { id: 'adipiscing', title: 'Adipiscing elit sed', state: 'done' },
];

/* One badge variant, two states: switching variants would add or remove the
   plate ring and change the frame height on toggle. */
function TaskBadge({ done }: { done: boolean }) {
  return (
    <Badge variant="plate" className={done ? 'home-prototype__badge home-prototype__badge--done' : 'home-prototype__badge'}>
      {done ? 'Ipsum' : 'Lorem'}
    </Badge>
  );
}

/* The cursor is an illustration of a prototype click: decorative, never a hit
   target, and remounted on each pulse so the tap replays. */
function HotspotCursor({ pulse }: { pulse: number }) {
  return (
    <span key={pulse} className="home-prototype__cursor" aria-hidden="true">
      <Icon name="cursor" />
    </span>
  );
}

function TaskRow(props: {
  task: Task;
  hot: boolean;
  pulse: number;
  onOpen: (id: string) => void;
  bindRow: (id: string, node: HTMLButtonElement | null) => void;
}) {
  const done = props.task.state === 'done';
  return (
    <li className="home-prototype__slot">
      <button
        type="button"
        ref={(node) => { props.bindRow(props.task.id, node); }}
        className={[
          'home-prototype__task',
          done ? 'home-prototype__task--done' : null,
          props.hot ? 'home-prototype__task--hot' : null,
        ].filter(Boolean).join(' ')}
        onClick={() => { props.onOpen(props.task.id); }}
      >
        <Icon
          name={done ? 'check-circle' : 'clock-countdown'}
          className="icon home-prototype__task-icon"
        />
        <span className="home-prototype__task-title">{props.task.title}</span>
        <TaskBadge done={done} />
      </button>
      {props.hot ? <HotspotCursor pulse={props.pulse} /> : null}
    </li>
  );
}

function ScreenFrame(props: {
  screenLabel: string;
  hidden: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className="home-prototype__screen"
      aria-label={props.screenLabel}
      aria-hidden={props.hidden ? true : undefined}
      inert={props.hidden ? true : undefined}
    >
      <div className="home-prototype__frame">{props.children}</div>
    </section>
  );
}

function BoardScreen(props: {
  tasks: readonly Task[];
  activeId: string;
  pulse: number;
  hidden: boolean;
  onOpen: (id: string) => void;
  bindRow: (id: string, node: HTMLButtonElement | null) => void;
}) {
  return (
    <ScreenFrame screenLabel="Board screen" hidden={props.hidden}>
      <div className="home-prototype__appbar">
        <span className="home-prototype__appname">
          <Icon name="frame-corners" />
          Lorem ipsum
        </span>
      </div>
      <ul className="home-prototype__tasks" aria-label="Tasks">
        {props.tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            hot={task.id === props.activeId}
            pulse={props.pulse}
            onOpen={props.onOpen}
            bindRow={props.bindRow}
          />
        ))}
      </ul>
    </ScreenFrame>
  );
}

function StatusToggle(props: { done: boolean; pulse: number; onToggle: () => void }) {
  return (
    <div className="home-prototype__action">
      <button type="button" className="home-prototype__toggle" aria-pressed={props.done} onClick={props.onToggle}>
        <Icon name={props.done ? 'check-circle' : 'clock-countdown'} />
        {props.done ? 'Amet consectetur' : 'Dolor sit'}
      </button>
      <HotspotCursor pulse={props.pulse} />
    </div>
  );
}

function DetailBody(props: { task: Task; pulse: number; onToggle: () => void }) {
  const done = props.task.state === 'done';
  return (
    <div className="home-prototype__detail">
      <div className="home-prototype__detail-head">
        <p className="home-prototype__detail-title">{props.task.title}</p>
        <TaskBadge done={done} />
      </div>
      <p className="home-prototype__detail-copy">Dolor sit amet, consectetur adipiscing elit.</p>
      <StatusToggle done={done} pulse={props.pulse} onToggle={props.onToggle} />
    </div>
  );
}

function DetailScreen(props: {
  task: Task;
  pulse: number;
  hidden: boolean;
  onToggle: () => void;
  onBack: () => void;
  backRef: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <ScreenFrame screenLabel="Detail screen" hidden={props.hidden}>
      <div className="home-prototype__appbar">
        <button type="button" ref={props.backRef} className="home-prototype__back" onClick={props.onBack}>
          <Icon name="arrow-left" />
          Back
        </button>
      </div>
      <DetailBody task={props.task} pulse={props.pulse} onToggle={props.onToggle} />
    </ScreenFrame>
  );
}

/* One clickable prototype loop inside one plate: open a task, change its state,
   go back and see the board update. Both screens share a grid cell so the
   canvas keeps one height in every state. */
export function PrototypePreview() {
  const [tasks, setTasks] = useState<Task[]>(() => INITIAL_TASKS.map((task) => ({ ...task })));
  const [view, setView] = useState<View>('board');
  const [selectedId, setSelectedId] = useState<string>(INITIAL_TASKS[0]?.id ?? 'brief');
  const [pulse, setPulse] = useState(0);
  const rows = useRef<Record<string, HTMLButtonElement | null>>({});
  const back = useRef<HTMLButtonElement | null>(null);
  const focusTarget = useRef<'detail' | 'board' | null>(null);

  const task = tasks.find((item) => item.id === selectedId);
  if (!task) return null;

  /* Focus moves on the next frame, after the newly shown screen leaves the
     hidden and inert tree and the browser has recalculated its style. */
  useEffect(() => {
    const target = focusTarget.current;
    if (!target) return undefined;
    focusTarget.current = null;
    const frame = requestAnimationFrame(() => {
      if (target === 'detail') back.current?.focus();
      else rows.current[selectedId]?.focus();
    });
    return () => { cancelAnimationFrame(frame); };
  }, [view, selectedId]);

  const bindRow = (id: string, node: HTMLButtonElement | null) => { rows.current[id] = node; };
  const openTask = (id: string) => {
    focusTarget.current = 'detail';
    setSelectedId(id);
    setView('detail');
    setPulse((value) => value + 1);
  };
  const goBack = () => {
    focusTarget.current = 'board';
    setView('board');
    setPulse((value) => value + 1);
  };
  const toggle = () => {
    setTasks((current) => current.map((item) => item.id === selectedId
      ? { ...item, state: item.state === 'done' ? 'open' : 'done' }
      : item));
    setPulse((value) => value + 1);
  };

  return (
    <Surface surface="plate" className="home-prototype">
      <div className="home-prototype__screens">
        <BoardScreen
          tasks={tasks}
          activeId={selectedId}
          pulse={pulse}
          hidden={view !== 'board'}
          onOpen={openTask}
          bindRow={bindRow}
        />
        <DetailScreen
          task={task}
          pulse={pulse}
          hidden={view !== 'detail'}
          onToggle={toggle}
          onBack={goBack}
          backRef={back}
        />
      </div>
    </Surface>
  );
}
