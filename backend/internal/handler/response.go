package handler

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"

	"github.com/sahfiann/stockflow/backend/internal/model"
)

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		log.Printf("encode json response: %v", err)
	}
}

func writeError(w http.ResponseWriter, err error) {
	var appErr *model.AppError
	if errors.As(err, &appErr) {
		writeJSON(w, appErr.Status, model.ErrorResponse{Error: appErr.Detail})
		return
	}

	log.Printf("unhandled error: %v", err)
	writeJSON(w, http.StatusInternalServerError, model.ErrorResponse{
		Error: model.ErrorDetail{
			Code:    model.ErrCodeInternal,
			Message: "internal server error",
		},
	})
}

func decodeJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(dst); err != nil {
		return model.NewValidationError("invalid JSON request body")
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		return model.NewValidationError("request body must contain a single JSON object")
	}
	return nil
}

func parsePathID(r *http.Request, param string) (int, error) {
	raw := r.PathValue(param)
	id, err := strconv.Atoi(raw)
	if err != nil || id <= 0 {
		return 0, model.NewValidationError("invalid " + param + " parameter")
	}
	return id, nil
}
