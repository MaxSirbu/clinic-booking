import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { RoomView } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { Failure, Field, ListState, onSubmit, text } from "../../components/form.tsx";
import { Modal } from "../../components/Modal.tsx";
import { useLanguage } from "../../language.ts";
import { useRooms } from "../../queries.ts";

/** Rooms and equipment that only one appointment can use at a time. */
export function Rooms() {
  const { t } = useLanguage();
  const rooms = useRooms();
  const [edited, setEdited] = useState<RoomView | "new" | null>(null);
  return (
    <section className="part">
      <h2>{t.rooms.title}</h2>
      <p>{t.rooms.why}</p>
      <ListState query={rooms}>{null}</ListState>
      <ul className="rows">
        {rooms.data?.map((room) => (
          <li key={room.id}>
            <button type="button" className="link" onClick={() => setEdited(room)}>
              {room.name}
            </button>
            {!room.active && <span className="status">{t.rooms.closed}</span>}
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="button quiet" onClick={() => setEdited("new")}>
          {t.rooms.add}
        </button>
      </div>
      {edited && (
        <RoomForm room={edited === "new" ? null : edited} onClose={() => setEdited(null)} />
      )}
    </section>
  );
}

function RoomForm({ room, onClose }: { room: RoomView | null; onClose: () => void }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (form: FormData) => {
      const body = { name: text(form, "name"), active: form.has("active") };
      return room ? api("PUT", `/admin/rooms/${room.id}`, body) : api("POST", "/admin/rooms", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "rooms"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
      onClose();
    },
  });
  return (
    <Modal title={room ? t.rooms.edit : t.rooms.add} onClose={onClose}>
      <form onSubmit={onSubmit(save.mutate)}>
        <Field label={t.rooms.name} name="name" defaultValue={room?.name} maxLength={60} required />
        <label className="check">
          <input type="checkbox" name="active" defaultChecked={room?.active ?? true} />
          {t.rooms.active}
        </label>
        <Failure error={save.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={save.isPending}>
            {t.save}
          </button>
          <button type="button" className="button quiet" onClick={onClose}>
            {t.cancel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
