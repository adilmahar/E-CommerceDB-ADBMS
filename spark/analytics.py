# PySpark analytics. Runs locally (no Hadoop needed).
# Usage: python analytics.py transactions.csv results.json
import sys, json
from pyspark.sql import SparkSession, functions as F, Window

inp, out = sys.argv[1], sys.argv[2]
spark = (SparkSession.builder.master("local[*]").appName("EcommerceAnalytics")
         .config("spark.ui.enabled", "false").getOrCreate())
spark.sparkContext.setLogLevel("ERROR")

df = spark.read.csv(inp, header=True, inferSchema=True)
df = (df.withColumn("revenue", F.col("revenue").cast("double"))
        .withColumn("order_date", F.to_timestamp("order_date"))
        .withColumn("month", F.date_format("order_date", "yyyy-MM")))

# 1) monthly revenue + growth % compared to the previous month
monthly = df.groupBy("month").agg(F.round(F.sum("revenue"), 2).alias("revenue"),
                                  F.countDistinct("order_id").alias("orders")).orderBy("month")
w = Window.orderBy("month")
monthly = monthly.withColumn("growth_pct", F.round((F.col("revenue") - F.lag("revenue").over(w)) / F.lag("revenue").over(w) * 100, 1))

# 2) top products, category totals, top customers, revenue by country
top_products = (df.groupBy("product_name").agg(F.sum("quantity").alias("units"), F.round(F.sum("revenue"), 2).alias("revenue"))
                  .orderBy(F.desc("revenue")).limit(10))
by_category = df.groupBy("category").agg(F.round(F.sum("revenue"), 2).alias("revenue")).orderBy(F.desc("revenue"))
top_customers = (df.groupBy("customer_name").agg(F.countDistinct("order_id").alias("orders"), F.round(F.sum("revenue"), 2).alias("spent"))
                   .orderBy(F.desc("spent")).limit(10))
by_country = df.groupBy("country").agg(F.round(F.sum("revenue"), 2).alias("revenue")).orderBy(F.desc("revenue"))

rows = lambda d: [r.asDict() for r in d.collect()]
summary = df.agg(F.count("*").alias("lines"), F.round(F.sum("revenue"), 2).alias("revenue"),
                 F.round(F.avg("revenue"), 2).alias("avg_line")).collect()[0].asDict()
result = {"summary": summary, "monthly": rows(monthly), "top_products": rows(top_products),
          "by_category": rows(by_category), "top_customers": rows(top_customers), "by_country": rows(by_country)}
with open(out, "w") as f:
    json.dump(result, f, default=str)
spark.stop()
