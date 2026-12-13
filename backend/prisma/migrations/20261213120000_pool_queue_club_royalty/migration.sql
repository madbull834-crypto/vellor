-- CreateTable
CREATE TABLE "PoolQueue" (
    "id" BIGSERIAL NOT NULL,
    "account" VARCHAR(42) NOT NULL,
    "pool" INTEGER NOT NULL,
    "level" INTEGER NOT NULL,
    "amount" DECIMAL(78,0) NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "txHash" VARCHAR(66) NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PoolQueue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubRoyalty" (
    "id" BIGSERIAL NOT NULL,
    "rank" INTEGER NOT NULL,
    "amount" DECIMAL(78,0) NOT NULL,
    "members" BIGINT NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "txHash" VARCHAR(66) NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClubRoyalty_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PoolQueue_account_idx" ON "PoolQueue"("account");

-- CreateIndex
CREATE UNIQUE INDEX "PoolQueue_txHash_logIndex_key" ON "PoolQueue"("txHash", "logIndex");

-- CreateIndex
CREATE INDEX "ClubRoyalty_rank_idx" ON "ClubRoyalty"("rank");

-- CreateIndex
CREATE UNIQUE INDEX "ClubRoyalty_txHash_logIndex_key" ON "ClubRoyalty"("txHash", "logIndex");

