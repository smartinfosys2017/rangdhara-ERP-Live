-- CreateTable
CREATE TABLE "RequisitionSlip" (
    "id" VARCHAR(36) NOT NULL,
    "requisitionNumber" VARCHAR(100) NOT NULL,
    "requisitionDate" TIMESTAMP(3) NOT NULL,
    "departmentId" VARCHAR(36) NOT NULL,
    "purpose" TEXT,
    "deliveryWithinDays" INTEGER NOT NULL DEFAULT 0,
    "remarks" TEXT,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "approvalStatus" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "createby" TEXT,
    "updateby" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "customFields" JSONB DEFAULT '{}',

    CONSTRAINT "RequisitionSlip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequisitionSlipItem" (
    "id" VARCHAR(36) NOT NULL,
    "requisitionSlipId" VARCHAR(36) NOT NULL,
    "itemGroupId" VARCHAR(36) NOT NULL,
    "itemMasterId" VARCHAR(36) NOT NULL,
    "itemConditionId" VARCHAR(36),
    "itemBrandId" VARCHAR(36),
    "qty" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "unitId" VARCHAR(36) NOT NULL,
    "displayQuantities" JSONB,
    "remarks" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "RequisitionSlipItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RequisitionSlip_requisitionNumber_key" ON "RequisitionSlip"("requisitionNumber");

-- CreateIndex
CREATE INDEX "RequisitionSlip_requisitionDate_idx" ON "RequisitionSlip"("requisitionDate");

-- CreateIndex
CREATE INDEX "RequisitionSlip_departmentId_idx" ON "RequisitionSlip"("departmentId");

-- CreateIndex
CREATE INDEX "RequisitionSlip_approvalStatus_idx" ON "RequisitionSlip"("approvalStatus");

-- CreateIndex
CREATE INDEX "RequisitionSlip_status_idx" ON "RequisitionSlip"("status");

-- CreateIndex
CREATE INDEX "RequisitionSlip_deletedAt_idx" ON "RequisitionSlip"("deletedAt");

-- CreateIndex
CREATE INDEX "RequisitionSlipItem_requisitionSlipId_idx" ON "RequisitionSlipItem"("requisitionSlipId");

-- CreateIndex
CREATE INDEX "RequisitionSlipItem_itemGroupId_idx" ON "RequisitionSlipItem"("itemGroupId");

-- CreateIndex
CREATE INDEX "RequisitionSlipItem_itemMasterId_idx" ON "RequisitionSlipItem"("itemMasterId");

-- CreateIndex
CREATE INDEX "RequisitionSlipItem_itemBrandId_idx" ON "RequisitionSlipItem"("itemBrandId");

-- AddForeignKey
ALTER TABLE "RequisitionSlipItem" ADD CONSTRAINT "RequisitionSlipItem_requisitionSlipId_fkey" FOREIGN KEY ("requisitionSlipId") REFERENCES "RequisitionSlip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
