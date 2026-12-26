import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import type { ProductView } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { FormModal, FormWindow } from "../../components/FormModal.tsx";
import { Field, ListState, text } from "../../components/form.tsx";
import { Modal } from "../../components/Modal.tsx";
import { MethodChoice, readCents, readMethod } from "../../components/MoneyFields.tsx";
import { Page } from "../../components/Page.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useProducts, useStockMoves } from "../../queries.ts";

export function Stock() {
  const { t } = useLanguage();
  const products = useProducts();
  const [edited, setEdited] = useState<ProductView | "new" | null>(null);
  const [explained, setExplained] = useState<ProductView | null>(null);
  return (
    <Page title={t.menu.stock}>
      <p>{t.stock.why}</p>
      <ListState query={products} empty={products.data?.length === 0}>
        {t.stock.empty}
      </ListState>
      {products.data && products.data.length > 0 && (
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>{t.stock.product}</th>
                <th className="number">{t.stock.left}</th>
                <th>
                  <span className="visually-hidden">{t.stock.change}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {products.data.map((p) => (
                <tr key={p.id}>
                  <td>
                    <button type="button" className="link" onClick={() => setEdited(p)}>
                      {p.name}
                    </button>{" "}
                    {!p.active && <span className="status">{t.stock.retired}</span>}
                    {p.active && p.left <= p.lowAt && (
                      <span className="status pending">{t.stock.low}</span>
                    )}
                  </td>
                  <td className="number">
                    <button type="button" className="link" onClick={() => setExplained(p)}>
                      {p.left} {p.unit}
                    </button>
                  </td>
                  <td className="number">
                    <Purchase product={p} /> <Count product={p} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="actions">
        <button type="button" className="button" onClick={() => setEdited("new")}>
          {t.stock.add}
        </button>
      </div>
      {edited && (
        <ProductForm product={edited === "new" ? null : edited} onClose={() => setEdited(null)} />
      )}
      {explained && <Moves product={explained} onClose={() => setExplained(null)} />}
    </Page>
  );
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["products"] });
    queryClient.invalidateQueries({ queryKey: ["money"] });
  };
}

function ProductForm({ product, onClose }: { product: ProductView | null; onClose: () => void }) {
  const { t } = useLanguage();
  const refresh = useRefresh();
  return (
    <FormWindow
      title={product ? t.stock.edit : t.stock.add}
      onClose={onClose}
      onSave={async (form) => {
        const body = {
          name: text(form, "name"),
          unit: text(form, "unit"),
          lowAt: Number(form.get("lowAt")),
          active: form.has("active"),
        };
        await (product
          ? api("PUT", `/admin/products/${product.id}`, body)
          : api("POST", "/admin/products", body));
        refresh();
      }}
    >
      <Field
        label={t.services.name}
        name="name"
        defaultValue={product?.name}
        minLength={2}
        required
      />
      <div className="fields">
        <Field
          label={t.stock.unit}
          name="unit"
          defaultValue={product?.unit}
          maxLength={20}
          hint={t.stock.unitHint}
          required
        />
        <Field
          label={t.stock.lowAt}
          name="lowAt"
          type="number"
          min={0}
          defaultValue={product?.lowAt ?? 0}
          required
        />
      </div>
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={product?.active ?? true} />
        {t.stock.active}
      </label>
    </FormWindow>
  );
}

function Purchase({ product }: { product: ProductView }) {
  const { t } = useLanguage();
  const refresh = useRefresh();
  return (
    <FormModal
      button={t.stock.bought}
      title={t.stock.boughtTitle(product.name)}
      onSave={async (form) => {
        const amountCents = readCents(form, "cost");
        await api("POST", `/admin/products/${product.id}/purchases`, {
          quantity: Number(form.get("quantity")),
          cost: amountCents > 0 ? { amountCents, method: readMethod(form) } : null,
        });
        refresh();
      }}
    >
      <Field label={t.stock.howMuch(product.unit)} name="quantity" type="number" min={1} required />
      <div className="fields">
        <Field label={t.stock.cost} name="cost" type="number" min={0} step="0.01" />
        <MethodChoice />
      </div>
      <p className="hint">{t.stock.costHint}</p>
    </FormModal>
  );
}

function Count({ product }: { product: ProductView }) {
  const { t } = useLanguage();
  const refresh = useRefresh();
  return (
    <FormModal
      button={t.stock.count}
      title={t.stock.countTitle(product.name)}
      onSave={async (form) => {
        await api("POST", `/admin/products/${product.id}/count`, {
          left: Number(form.get("left")),
          note: text(form, "note"),
        });
        refresh();
      }}
    >
      <Field
        label={t.stock.reallyLeft(product.unit)}
        name="left"
        type="number"
        min={0}
        defaultValue={Math.max(0, product.left)}
        required
      />
      <Field label={t.money.note} name="note" maxLength={200} />
    </FormModal>
  );
}

function Moves({ product, onClose }: { product: ProductView; onClose: () => void }) {
  const { t } = useLanguage();
  const format = useFormat();
  const moves = useStockMoves(product.id);
  return (
    <Modal title={product.name} onClose={onClose}>
      <ListState query={moves} empty={moves.data?.length === 0}>
        {t.stock.noMoves}
      </ListState>
      <ul className="history">
        {moves.data?.map((m) => (
          <li key={m.id}>
            <strong>
              {m.change > 0 ? "+" : "−"}
              {Math.abs(m.change)} {product.unit}
            </strong>
            ,{" "}
            {m.appointmentId ? (
              <Link to={`/appointments/${m.appointmentId}`}>{t.stock.reasons[m.reason]}</Link>
            ) : (
              t.stock.reasons[m.reason]
            )}
            {m.note && `: ${m.note}`}
            <span className="hint">
              {" "}
              {[format.shortDate(m.createdAt), m.userName].filter(Boolean).join(", ")}
            </span>
          </li>
        ))}
      </ul>
      <div className="actions">
        <button type="button" className="button quiet" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </Modal>
  );
}
