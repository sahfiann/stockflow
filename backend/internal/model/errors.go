package model

import (
	"fmt"
	"net/http"
)

const (
	ErrCodeValidation           = "VALIDATION_ERROR"
	ErrCodeNotFound             = "NOT_FOUND"
	ErrCodeConflict             = "CONFLICT"
	ErrCodeDuplicateSKU         = "DUPLICATE_SKU"
	ErrCodeProductHasHistory    = "PRODUCT_HAS_HISTORY"
	ErrCodeInsufficientStock    = "INSUFFICIENT_STOCK"
	ErrCodeOrderAlreadyCancelled = "ORDER_ALREADY_CANCELLED"
	ErrCodeInternal             = "INTERNAL_ERROR"
)

// ErrorDetail represents the standardized API error payload.
type ErrorDetail struct {
	Code      string `json:"code"`
	SKU       string `json:"sku,omitempty"`
	Available *int   `json:"available,omitempty"`
	Message   string `json:"message,omitempty"`
}

// ErrorResponse wraps ErrorDetail in the top-level "error" envelope.
type ErrorResponse struct {
	Error ErrorDetail `json:"error"`
}

// AppError represents a domain or HTTP error with a status code and structured detail.
type AppError struct {
	Status int
	Detail ErrorDetail
	Err    error
}

func (e *AppError) Error() string {
	if e.Detail.Message != "" {
		return fmt.Sprintf("%s: %s", e.Detail.Code, e.Detail.Message)
	}
	return e.Detail.Code
}

func (e *AppError) Unwrap() error {
	return e.Err
}

// NewValidationError builds a 400 Bad Request AppError.
func NewValidationError(message string) *AppError {
	return &AppError{
		Status: http.StatusBadRequest,
		Detail: ErrorDetail{
			Code:    ErrCodeValidation,
			Message: message,
		},
	}
}

// NewNotFoundError builds a 404 Not Found AppError.
func NewNotFoundError(message string) *AppError {
	return &AppError{
		Status: http.StatusNotFound,
		Detail: ErrorDetail{
			Code:    ErrCodeNotFound,
			Message: message,
		},
	}
}

// NewDuplicateSKUError builds a 409 Conflict AppError for duplicate SKU.
func NewDuplicateSKUError(sku string) *AppError {
	return &AppError{
		Status: http.StatusConflict,
		Detail: ErrorDetail{
			Code:    ErrCodeDuplicateSKU,
			SKU:     sku,
			Message: fmt.Sprintf("product with sku %q already exists", sku),
		},
	}
}

// NewProductHasHistoryError builds a 409 Conflict AppError when deleting a product with movements.
func NewProductHasHistoryError() *AppError {
	return &AppError{
		Status: http.StatusConflict,
		Detail: ErrorDetail{
			Code: ErrCodeProductHasHistory,
		},
	}
}

// NewInsufficientStockError builds a 409 Conflict AppError when stock is insufficient.
func NewInsufficientStockError(sku string, available int) *AppError {
	avail := available
	return &AppError{
		Status: http.StatusConflict,
		Detail: ErrorDetail{
			Code:      ErrCodeInsufficientStock,
			SKU:       sku,
			Available: &avail,
		},
	}
}

// NewOrderAlreadyCancelledError builds a 409 Conflict AppError when cancelling a cancelled order.
func NewOrderAlreadyCancelledError(orderID int) *AppError {
	return &AppError{
		Status: http.StatusConflict,
		Detail: ErrorDetail{
			Code:    ErrCodeOrderAlreadyCancelled,
			Message: fmt.Sprintf("order %d is already cancelled", orderID),
		},
	}
}
