
import json
import os
import uuid
import logging
from datetime import date
from decimal import Decimal, InvalidOperation

import boto3
from botocore.config import Config
from boto3.dynamodb.conditions import Key

logger = logging.getLogger()
logger.setLevel(logging.INFO)

table = boto3.resource(
    "dynamodb",
    config=Config(
        retries={
            "mode": "standard",
            "total_max_attempts": 3
        }
    )
).Table(os.environ["TABLE_NAME"])


def respond(status, data):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(data, default=str)
    }


def lambda_handler(event, context):
    # Identify the user through API Gateway's verified JWT.
    claims = (
        event.get("requestContext", {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    )

    user_id = claims.get("sub")

    if not user_id:
        return respond(401, {"message": "Unauthorized"})

    method = (
        event.get("requestContext", {})
        .get("http", {})
        .get("method", "")
    )

    try:
        if method == "GET":
            result = table.query(
                KeyConditionExpression=Key("userId").eq(user_id)
            )

            records = result.get("Items", [])

            params = event.get("queryStringParameters") or {}
            category = params.get("category")

            if category:
                records = [
                    item for item in records
                    if item.get("category") == category
                ]

            # Keep "expenses" for compatibility with Milestone 2.
            return respond(200, {"expenses": records})

        if method == "POST":
            try:
                data = json.loads(event.get("body") or "{}")

                amount = Decimal(str(data["amount"]))
                category = data["category"]
                expense_date = data["date"]
                description = data.get("description", "")
                record_type = data.get("type", "expense")

                if record_type not in ("expense", "income", "debt"):
                    raise ValueError()

                if (
                    not amount.is_finite()
                    or amount <= 0
                    or amount > 1000000
                    or amount.as_tuple().exponent < -2
                ):
                    raise ValueError()

                if (
                    not isinstance(category, str)
                    or not 1 <= len(category) <= 50
                    or not isinstance(description, str)
                    or len(description) > 200
                ):
                    raise ValueError()

                date.fromisoformat(expense_date)

            except (
                ValueError,
                KeyError,
                TypeError,
                InvalidOperation,
                json.JSONDecodeError
            ):
                return respond(400, {
                    "message": "Invalid financial information"
                })

            record = {
                "userId": user_id,
                "expenseId": str(uuid.uuid4()),
                "type": record_type,
                "amount": amount,
                "category": category,
                "date": expense_date,
                "description": description
            }

            table.put_item(Item=record)

            return respond(201, {"expense": record})

        return respond(405, {"message": "Method not allowed"})

    except Exception:
        logger.exception("Financial operation failed")
        return respond(500, {
            "message": "Unable to process financial record"
        })
