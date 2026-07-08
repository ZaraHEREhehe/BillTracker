import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
} from '@dnd-kit/core';
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

/**
 * Drag handle + sort-chevron header cell. Column position is reorderable via
 * the grip handle; clicking the label still sorts (when `sortable`) so the
 * two interactions don't fight over the same pointer gesture.
 */
function DraggableTh({ col, sort, onSort }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: col.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 1 : undefined,
    width: col.width,
    ...col.style,
  };

  const active = sort?.by === col.sortKey;

  return (
    <th
      ref={setNodeRef}
      style={style}
      className={
        col.thClassName ??
        `px-[14px] py-[10px] text-[9px] font-bold text-brand-textFaint uppercase tracking-[0.6px] whitespace-nowrap bg-[rgba(102,126,234,.04)] ${col.align === 'right' ? 'text-right' : 'text-left'}`
      }
    >
      <span className="inline-flex items-center gap-[6px]">
        <span
          {...attributes}
          {...listeners}
          title="Drag to reorder column"
          className="cursor-grab active:cursor-grabbing text-brand-textFaint/50 hover:text-brand-textFaint touch-none"
        >
          <i className="fa fa-grip-vertical text-[9px]"/>
        </span>
        {col.sortable ? (
          <span
            onClick={() => onSort?.(col.sortKey)}
            className="cursor-pointer select-none hover:text-brand-blueDeep transition-colors inline-flex items-center gap-[5px]"
          >
            {col.label}
            {active
              ? <i className={`fa fa-chevron-${sort.dir === 'desc' ? 'down' : 'up'} text-[8px] text-brand-blueDeep`}/>
              : <i className="fa fa-sort text-[8px] opacity-30"/>}
          </span>
        ) : (
          <span className="select-none">{col.label}</span>
        )}
      </span>
    </th>
  );
}

/**
 * Renders a reorderable <thead><tr>...</tr></thead>. Pass the same `order`
 * array (from useColumnOrder) used to render body cells so header and rows
 * stay in sync.
 *
 * columns: [{ id, label, sortKey, sortable, align, width, thClassName }]
 */
export default function DraggableTableHead({ columns, order, onReorder, sort, onSort }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const byId = Object.fromEntries(columns.map(c => [c.id, c]));
  const ordered = order.map(id => byId[id]).filter(Boolean);

  function handleDragEnd(event) {
    const { active, over } = event;
    if (over && active.id !== over.id) onReorder(active.id, over.id);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      accessibility={{ container: document.body }}
    >
      <thead>
        <SortableContext items={order} strategy={horizontalListSortingStrategy}>
          <tr className="border-b border-brand-border text-left">
            {ordered.map(col => (
              <DraggableTh key={col.id} col={col} sort={sort} onSort={onSort}/>
            ))}
          </tr>
        </SortableContext>
      </thead>
    </DndContext>
  );
}

/** Returns `columns` reordered to match `order`, for rendering body <td>s in sync with the header. */
export function orderColumns(order, columns) {
  const byId = Object.fromEntries(columns.map(c => [c.id, c]));
  return order.map(id => byId[id]).filter(Boolean);
}
