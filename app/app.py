import csv
import io
import os
from datetime import datetime

import boto3
from botocore.exceptions import ClientError, NoCredentialsError
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

S3_BUCKET = os.environ.get("S3_BUCKET", "spidersilk-csv-store")
AWS_REGION = os.environ.get("AWS_REGION", "us-east-1")
S3_PREFIX = os.environ.get("S3_PREFIX", "processed/")

CSV_COLUMNS = ["item_id", "product_name", "price"]


def s3_client():
    return boto3.client("s3", region_name=AWS_REGION)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/upload", methods=["POST"])
def upload():
    if "csv_file" not in request.files:
        return jsonify({"error": "No file provided"}), 400

    file = request.files["csv_file"]
    if not file.filename.lower().endswith(".csv"):
        return jsonify({"error": "Only .csv files accepted"}), 400

    raw = file.read().decode("utf-8", errors="replace")
    reader = csv.reader(io.StringIO(raw))
    rows = []
    for r in reader:
        if len(r) >= 3:
            rows.append({
                "item_id":      r[0].strip().strip('"'),
                "product_name": r[1].strip().strip('"'),
                "price":        r[2].strip().strip('"'),
            })

    timestamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    s3_key = f"{S3_PREFIX}{timestamp}_{file.filename}"
    s3_status = "skipped"
    try:
        s3_client().put_object(
            Bucket=S3_BUCKET,
            Key=s3_key,
            Body=raw.encode("utf-8"),
            ContentType="text/csv",
        )
        s3_status = "uploaded"
    except (ClientError, NoCredentialsError) as exc:
        s3_status = f"error: {exc}"

    return jsonify({
        "filename":  file.filename,
        "s3_key":    s3_key,
        "s3_status": s3_status,
        "columns":   CSV_COLUMNS,
        "rows":      rows,
        "row_count": len(rows),
    })


@app.route("/files")
def list_files():
    try:
        resp = s3_client().list_objects_v2(Bucket=S3_BUCKET, Prefix=S3_PREFIX)
        files = [
            {
                "key":           obj["Key"],
                "filename":      obj["Key"].split("/")[-1],
                "size_kb":       round(obj["Size"] / 1024, 1),
                "last_modified": obj["LastModified"].strftime("%Y-%m-%d %H:%M UTC"),
            }
            for obj in resp.get("Contents", [])
        ]
        return jsonify({"files": files})
    except (ClientError, NoCredentialsError) as exc:
        return jsonify({"files": [], "error": str(exc)})


@app.route("/health")
def health():
    return jsonify({"status": "ok"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
