-- Per-colour product images: a photo may belong to one option value (a colour).
ALTER TABLE "ProductImage" ADD COLUMN "colorValueId" TEXT;

-- CreateIndex
CREATE INDEX "ProductImage_colorValueId_idx" ON "ProductImage"("colorValueId");

-- AddForeignKey
ALTER TABLE "ProductImage" ADD CONSTRAINT "ProductImage_colorValueId_fkey" FOREIGN KEY ("colorValueId") REFERENCES "ProductOptionValue"("id") ON DELETE SET NULL ON UPDATE CASCADE;
