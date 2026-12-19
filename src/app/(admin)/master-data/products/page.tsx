import { ProductsPage } from "@/features/master-data";
import { RequirePermission } from "@/components/require-permission";

/**
 * `?category=` and `?sub=` open the list already filtered, which is where the Categories page links to. They are
 * read here, on the server component, so the client page needs no Suspense boundary for useSearchParams.
 * `?repaint=` opens that product's repaint window, with `?colour=` and `?need=` saying what a quotation asks of it.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { category, sub, repaint, colour, need } = await searchParams;

  return (
    <RequirePermission permission="PRODUCT_VIEW">
      <ProductsPage
        initialCategoryId={typeof category === "string" ? category : ""}
        initialSubCategoryId={typeof sub === "string" ? sub : ""}
        repaint={
          typeof repaint === "string"
            ? { productId: repaint, need: Number(colour) && Number(need) ? { colourId: Number(colour), quantity: Number(need) } : undefined }
            : undefined
        }
      />
    </RequirePermission>
  );
}
